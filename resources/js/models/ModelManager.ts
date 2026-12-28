/** Browser-side TinyASR model and runtime asset manager. */

export interface AssetDescriptor {
    file: string
    bytes: number
    sha256: string
}

export interface ModelDescriptor {
    version: string
    languages: string[]
    model: AssetDescriptor
    vad: AssetDescriptor
}

export interface AssetManifest {
    revision?: string
    models: Record<string, ModelDescriptor>
    assets?: Record<string, AssetDescriptor>
}

/** The parts of the public VoiceConfig used by this layer. */
export interface VoiceModelConfig {
    baseUrl: string
    manifest: AssetManifest
    language?: string
    cacheName?: string
}

export interface ResolvedModel {
    id: string
    language: string
    model: ModelDescriptor
}

export interface LoadOptions {
    cache?: boolean
    signal?: AbortSignal
    onProgress?: (loaded: number, total: number, file?: string) => void
    force?: boolean
}

export type ModelStatus = 'ready' | 'missing' | 'corrupted' | 'outdated' | 'unsupported'

export interface ModelCheck {
    status: ModelStatus
    bytes: number
    version?: string
}

export class VoiceModelError extends Error {
    readonly code: string
    readonly cause?: unknown

    constructor(code: string, message: string, cause?: unknown) {
        super(message)
        this.name = 'VoiceInputModelError'
        this.code = code
        this.cause = cause
    }
}

type RuntimeAssetName = 'wasm' | 'worker' | 'worklet' | 'js' | 'css'
type LoadedAssets = Record<'wasm' | 'worker' | 'worklet' | 'model' | 'vad', ArrayBuffer>
type ProgressCallback = NonNullable<LoadOptions['onProgress']>

interface CacheMarker {
    version: string
    modelId: string
    complete: true
    files: string[]
    digests: Record<string, string>
}

const EMPTY = new ArrayBuffer(0)

// A module containing i8x16.relaxed_swizzle. Probe support without compiling
// either model runtime on the UI thread.
function supportsRelaxedSimd(): boolean {
    try {
        return WebAssembly.validate(
            new Uint8Array([
                0, 97, 115, 109, 1, 0, 0, 0, 1, 6, 1, 96, 1, 123, 1, 123, 3, 2, 1, 0, 10, 11, 1, 9, 0, 32, 0,
                32, 0, 253, 128, 2, 11,
            ]),
        )
    } catch {
        return false
    }
}

const SHA256 = /^[0-9a-f]{64}$/i
const SAFE_FILE = /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[A-Za-z0-9._/-]+$/

interface InflightSubscriber {
    onProgress?: ProgressCallback
    aborted: boolean
}

interface InflightOperation {
    key: string
    controller: AbortController
    operation: Promise<LoadedAssets>
    subscribers: Set<InflightSubscriber>
    settled: boolean
}

/**
 * Downloads and verifies TinyASR model bundles. Duplicate callers share an
 * in-flight operation per model/version while different language bundles can
 * be installed concurrently. Cache Storage is optional. If it is unavailable,
 * `cache: false` still permits recognition. Model files remain compressed
 * because TinyASR's worker owns decompression.
 */
export class ModelManager {
    private readonly inflight = new Map<string, InflightOperation>()
    private readonly root: string
    private readonly cachePrefix: string

    constructor(private readonly config: VoiceModelConfig) {
        this.root = this.normaliseBaseUrl(config.baseUrl)
        this.cachePrefix = config.cacheName ?? 'filament-voice-input'
    }

    resolve(language: string = this.config.language ?? 'ar'): ResolvedModel {
        const wanted = language.trim().replaceAll('_', '-').toLowerCase()
        const models = Object.entries(this.config.manifest?.models ?? {})
        if (!models.length) throw new VoiceModelError('manifest', 'No TinyASR models are configured.')

        // A host can register a more specific model. Keep that exact match
        // ahead of Arabic script/numbering aliases and the shared GCC decoder.
        const candidates = [wanted]
        const region = /^ar-(?:arab-)?([a-z]{2})(?:-u(?:-[a-z0-9]{2,8})+)?$/u.exec(wanted)?.[1]
        if (region) {
            if (wanted !== 'ar-' + region) candidates.push('ar-' + region)
            if (/^(?:sa|kw|ae|qa|bh|om)$/u.test(region)) candidates.push('ar-gulf')
        }
        for (const candidate of candidates) {
            for (const [id, model] of models) {
                const hit = model.languages.find((item) => item.toLowerCase() === candidate)
                if (hit) return { id, language: hit, model }
            }
        }
        const base = wanted.split('-')[0]
        for (const [id, model] of models) {
            const hit =
                model.languages.find((item) => item.toLowerCase() === base) ??
                (id.toLowerCase() === base ? model.languages[0] : undefined)
            if (hit) return { id, language: hit, model }
        }

        throw new VoiceModelError('languageUnsupported', `No installed model supports “${language}”.`)
    }

    async load(
        language: string = this.config.language ?? 'ar',
        options: LoadOptions = {},
    ): Promise<LoadedAssets> {
        const resolved = this.resolve(language)
        this.throwIfAborted(options.signal)
        const useCache = options.cache !== false
        const force = useCache && options.force === true
        const key = `${resolved.id}@${resolved.model.version}|cache=${useCache ? '1' : '0'}|force=${force ? '1' : '0'}`
        let entry = this.inflight.get(key)
        if (!entry) {
            const controller = new AbortController()
            entry = {
                key,
                controller,
                operation: Promise.resolve({
                    wasm: EMPTY,
                    worker: EMPTY,
                    worklet: EMPTY,
                    model: EMPTY,
                    vad: EMPTY,
                }),
                subscribers: new Set(),
                settled: false,
            }
            this.inflight.set(key, entry)
            entry.operation = this.loadResolved(resolved, {
                ...options,
                cache: useCache,
                force,
                signal: controller.signal,
                onProgress: (loaded, total, file) => this.notifyProgress(entry!, loaded, total, file),
            })
            void entry.operation.then(
                () => this.finishInflight(entry!),
                () => this.finishInflight(entry!),
            )
        }

        return this.subscribeInflight(entry, options.signal, options.onProgress)
    }

    private notifyProgress(entry: InflightOperation, loaded: number, total: number, file?: string): void {
        for (const subscriber of entry.subscribers) {
            if (subscriber.aborted || !subscriber.onProgress) continue
            try {
                subscriber.onProgress(loaded, total, file)
            } catch {
                // A progress renderer must not cancel a verified download.
            }
        }
    }

    private finishInflight(entry: InflightOperation): void {
        entry.settled = true
        if (this.inflight.get(entry.key) === entry) this.inflight.delete(entry.key)
    }

    private subscribeInflight(
        entry: InflightOperation,
        signal: AbortSignal | undefined,
        onProgress: ProgressCallback | undefined,
    ): Promise<LoadedAssets> {
        this.throwIfAborted(signal)
        const subscriber: InflightSubscriber = { onProgress, aborted: false }
        entry.subscribers.add(subscriber)

        return new Promise<LoadedAssets>((resolve, reject) => {
            let cleaned = false
            const cleanup = () => {
                if (cleaned) return
                cleaned = true
                signal?.removeEventListener('abort', abort)
                entry.subscribers.delete(subscriber)
            }
            const abort = () => {
                if (subscriber.aborted) return
                subscriber.aborted = true
                cleanup()
                reject(new VoiceModelError('aborted', 'Model loading was cancelled.'))
                if (!entry.settled && entry.subscribers.size === 0) {
                    entry.controller.abort()
                    if (this.inflight.get(entry.key) === entry) this.inflight.delete(entry.key)
                }
            }

            signal?.addEventListener('abort', abort, { once: true })
            if (signal?.aborted) {
                abort()
                return
            }
            entry.operation.then(
                (value) => {
                    if (subscriber.aborted) return
                    const soleSubscriber =
                        Array.from(entry.subscribers).filter((candidate) => !candidate.aborted).length === 1
                    cleanup()
                    if (soleSubscriber) {
                        resolve(value)
                        return
                    }
                    try {
                        resolve(structuredClone(value))
                    } catch (error) {
                        reject(error)
                    }
                },
                (error) => {
                    if (subscriber.aborted) return
                    cleanup()
                    reject(error)
                },
            )
        })
    }

    async check(language: string = this.config.language ?? 'ar'): Promise<ModelCheck> {
        let resolved: ResolvedModel
        try {
            resolved = this.resolve(language)
        } catch (error) {
            if (
                error instanceof VoiceModelError &&
                (error.code === 'unsupported' || error.code === 'languageUnsupported')
            )
                return { status: 'unsupported', bytes: 0 }
            throw error
        }
        if (!this.cacheAvailable())
            return { status: 'unsupported', bytes: 0, version: resolved.model.version }

        let cache: Cache
        try {
            cache = await this.openCache(resolved)
        } catch (error) {
            const failure = this.cacheStorageError(error)
            if (failure.code === 'unsupported' || failure.code === 'storage')
                return { status: 'unsupported', bytes: 0, version: resolved.model.version }
            throw failure
        }
        const marker = await this.readMarker(cache, resolved)
        const keys = this.entries(resolved, marker)
        if (!marker) {
            if (await this.hasAnyEntry(cache, keys))
                return {
                    status: 'corrupted',
                    bytes: await this.cachedBytes(cache, keys),
                    version: resolved.model.version,
                }
            if (await this.hasOlderCache(resolved))
                return { status: 'outdated', bytes: 0, version: resolved.model.version }
            return { status: 'missing', bytes: 0, version: resolved.model.version }
        }
        if (
            marker.version !== resolved.model.version ||
            marker.modelId !== resolved.id ||
            !marker.complete ||
            !this.markerMatches(marker, keys)
        )
            return { status: 'outdated', bytes: 0, version: marker.version }

        let bytes = 0
        for (const entry of keys) {
            const response = await cache.match(entry.url)
            if (!response) return { status: 'missing', bytes, version: resolved.model.version }
            const data = await response.arrayBuffer()
            bytes += data.byteLength
            if (
                entry.descriptor.bytes !== data.byteLength ||
                (await sha256(data)) !== entry.descriptor.sha256.toLowerCase()
            )
                return { status: 'corrupted', bytes, version: resolved.model.version }
        }
        return { status: 'ready', bytes, version: resolved.model.version }
    }

    async remove(language: string = this.config.language ?? 'ar'): Promise<void> {
        const resolved = this.resolve(language)
        if (!this.cacheAvailable()) return
        const cacheName = this.cacheName(resolved)
        try {
            await caches.delete(cacheName)
            await this.deleteMatchingCaches(`${cacheName}-pending-`)
        } catch {
            // Cache removal is best effort when browser storage is unavailable.
        }
    }

    /**
     * Remove cached models. Passing a language scopes the operation to that
     * model, which lets the diagnostics screen switch languages without
     * evicting a sibling model the user explicitly installed. The no-argument
     * form remains the deliberate "clear all voice cache" operation.
     */
    async clear(language?: string): Promise<void> {
        if (!this.cacheAvailable()) return
        if (language !== undefined) {
            const resolved = this.resolve(language)
            await this.remove(language)
            // An upgrade may leave an older, still verified revision. Clear
            // only caches whose marker proves ownership by this root and ID.
            await this.pruneOlderCaches(resolved)
            return
        }
        try {
            const names = await caches.keys()
            await Promise.all(
                names
                    .filter((name) => name.startsWith(`${this.cachePrefix}-`))
                    .map((name) => caches.delete(name)),
            )
        } catch {
            // Cache removal is best effort when browser storage is unavailable.
        }
    }

    private async loadResolved(resolved: ResolvedModel, options: LoadOptions): Promise<LoadedAssets> {
        const useCache = options.cache !== false
        const cache =
            useCache && !options.force && this.cacheAvailable() ? await this.openCache(resolved) : null
        const marker = cache ? await this.readMarker(cache, resolved) : null
        const descriptors = this.entries(resolved, marker)
        const total = descriptors.reduce((sum, entry) => sum + entry.descriptor.bytes, 0)
        // Reuse unchanged assets across runtime updates. A complete marker
        // establishes ownership, but only freshly checked bytes are reused.
        const downloaded = new Map<string, ArrayBuffer>()
        if (
            cache &&
            marker &&
            marker.version === resolved.model.version &&
            marker.modelId === resolved.id &&
            marker.files.length === descriptors.length &&
            descriptors.every(
                ({ key }) => marker.files.includes(key) && SHA256.test(String(marker.digests[key])),
            )
        ) {
            for (const { key, url, descriptor } of descriptors) {
                this.throwIfAborted(options.signal)
                if (marker.digests[key].toLowerCase() !== descriptor.sha256.toLowerCase()) continue
                const response = await cache.match(url)
                if (!response) continue
                const bytes = await response.arrayBuffer()
                if (
                    bytes.byteLength === descriptor.bytes &&
                    (await sha256(bytes)) === descriptor.sha256.toLowerCase()
                )
                    downloaded.set(key, bytes)
            }
        }
        const complete = downloaded.size === descriptors.length
        let loaded = [...downloaded.values()].reduce((sum, data) => sum + data.byteLength, 0)
        if (loaded) options.onProgress?.(loaded, total)
        // One bounded set of five files. Only the shared operation may cancel
        // them. Each subscriber still owns its own cancellation signal.
        const transfers = new AbortController()
        const cancel = () => transfers.abort()
        this.throwIfAborted(options.signal)
        options.signal?.addEventListener('abort', cancel, { once: true })
        try {
            await Promise.all(
                descriptors
                    .filter((entry) => !downloaded.has(entry.key))
                    .map(async (entry) => {
                        let previous = 0
                        const bytes = await this.download(
                            entry.url,
                            entry.descriptor,
                            transfers.signal,
                            (part) => {
                                loaded += part - previous
                                previous = part
                                options.onProgress?.(loaded, total, entry.key)
                            },
                        )
                        downloaded.set(entry.key, bytes)
                    }),
            )
        } catch (error) {
            cancel()
            throw error
        } finally {
            options.signal?.removeEventListener('abort', cancel)
        }
        this.throwIfAborted(options.signal)
        if (!complete && useCache && this.cacheAvailable())
            await this.storeAtomically(resolved, descriptors, downloaded)
        return {
            wasm: downloaded.get('wasm') ?? EMPTY,
            worker: downloaded.get('worker') ?? EMPTY,
            worklet: downloaded.get('worklet') ?? EMPTY,
            model: downloaded.get('model') ?? EMPTY,
            vad: downloaded.get('vad') ?? EMPTY,
        }
    }

    private entries(
        resolved: ResolvedModel,
        marker?: CacheMarker | null,
    ): Array<{ key: string; url: string; descriptor: AssetDescriptor }> {
        const entries: Array<{ key: string; url: string; descriptor: AssetDescriptor }> = []
        const runtime = this.config.manifest.assets ?? {}
        const addRuntime = (key: RuntimeAssetName) => {
            // A valid portable cache stays available after a browser upgrade.
            // A fresh install or explicit refresh can opt into the faster binary.
            const descriptor =
                key === 'wasm' &&
                runtime.wasmRelaxed &&
                marker?.digests.wasm !== runtime.wasm?.sha256 &&
                supportsRelaxedSimd()
                    ? runtime.wasmRelaxed
                    : runtime[key]
            if (!descriptor) throw new VoiceModelError('manifest', 'Required runtime asset missing.')
            entries.push({
                key,
                url: this.assetUrl(descriptor.file),
                descriptor: this.safeDescriptor(descriptor),
            })
        }
        addRuntime('wasm')
        addRuntime('worker')
        addRuntime('worklet')
        entries.push({
            key: 'model',
            url: this.modelUrl(resolved, resolved.model.model),
            descriptor: this.safeDescriptor(resolved.model.model),
        })
        entries.push({
            key: 'vad',
            url: this.modelUrl(resolved, resolved.model.vad),
            descriptor: this.safeDescriptor(resolved.model.vad),
        })
        return entries
    }

    private async download(
        url: string,
        descriptor: AssetDescriptor,
        signal: AbortSignal | undefined,
        onProgress: (loaded: number) => void,
    ): Promise<ArrayBuffer> {
        this.throwIfAborted(signal)
        let response: Response
        let timedOut = false
        const request = new AbortController()
        const cancel = () => request.abort()
        const timeout = setTimeout(() => {
            timedOut = true
            request.abort()
        }, 120_000)
        signal?.addEventListener('abort', cancel, { once: true })
        try {
            response = await fetch(url, {
                cache: 'no-store',
                credentials: 'same-origin',
                mode: 'same-origin',
                redirect: 'error',
                signal: request.signal,
            })
        } catch (error) {
            clearTimeout(timeout)
            signal?.removeEventListener('abort', cancel)
            if (error instanceof VoiceModelError) throw error
            if (signal?.aborted) throw new VoiceModelError('aborted', 'Model download was cancelled.', error)
            if (timedOut)
                throw new VoiceModelError('timeout', `Timed out downloading ${descriptor.file}.`, error)
            throw new VoiceModelError('network', `Could not download ${descriptor.file}.`, error)
        }
        if (!response.ok) {
            clearTimeout(timeout)
            signal?.removeEventListener('abort', cancel)
            if (response.status === 404 || response.status === 410)
                throw new VoiceModelError(
                    'missingAsset',
                    `Voice asset ${descriptor.file} is missing from the deployment (${response.status}).`,
                )
            throw new VoiceModelError(
                'network',
                `Could not download ${descriptor.file} (${response.status}).`,
            )
        }

        const reader = response.body?.getReader()
        if (!reader) {
            try {
                const data = await response.arrayBuffer()
                onProgress(data.byteLength)
                return await this.verify(data, descriptor)
            } finally {
                clearTimeout(timeout)
                signal?.removeEventListener('abort', cancel)
            }
        }
        const chunks: Uint8Array[] = []
        let size = 0
        try {
            for (;;) {
                this.throwIfAborted(signal)
                const next = await reader.read()
                if (next.done) break
                if (next.value) {
                    chunks.push(next.value)
                    size += next.value.byteLength
                    onProgress(size)
                    // Prevent a bad server from causing unbounded growth.
                    if (descriptor.bytes > 0 && size > descriptor.bytes)
                        throw new VoiceModelError(
                            'integrity',
                            `Downloaded ${descriptor.file} is larger than its manifest.`,
                        )
                }
            }
        } catch (error) {
            if (error instanceof VoiceModelError) throw error
            if (signal?.aborted) throw new VoiceModelError('aborted', 'Model download was cancelled.', error)
            if (timedOut)
                throw new VoiceModelError('timeout', `Timed out downloading ${descriptor.file}.`, error)
            throw new VoiceModelError('network', `Could not download ${descriptor.file}.`, error)
        } finally {
            reader.releaseLock()
            clearTimeout(timeout)
            signal?.removeEventListener('abort', cancel)
        }
        const data = new Uint8Array(size)
        let offset = 0
        for (const chunk of chunks) {
            data.set(chunk, offset)
            offset += chunk.byteLength
        }
        return this.verify(data.buffer, descriptor)
    }

    private async verify(data: ArrayBuffer, descriptor: AssetDescriptor): Promise<ArrayBuffer> {
        if (data.byteLength !== descriptor.bytes || (await sha256(data)) !== descriptor.sha256.toLowerCase())
            throw new VoiceModelError('integrity', `Integrity verification failed for ${descriptor.file}.`)
        return data
    }

    private async storeAtomically(
        resolved: ResolvedModel,
        entries: Array<{ key: string; url: string; descriptor: AssetDescriptor }>,
        buffers: Map<string, ArrayBuffer>,
    ): Promise<void> {
        const finalName = this.cacheName(resolved)
        if (typeof globalThis.navigator?.storage?.estimate === 'function') {
            const estimate = await navigator.storage.estimate().catch(() => null)
            const size = entries.reduce((n, e) => n + e.descriptor.bytes, 0)
            if (estimate?.quota && estimate.quota - (estimate.usage ?? 0) < size * 2) {
                throw new VoiceModelError('storage', 'Insufficient storage for a verified copy.')
            }
        }
        let existingCacheNames: string[] = []
        try {
            existingCacheNames = await caches.keys()
        } catch {
            // Cache enumeration is advisory. Installation can continue without cleanup.
        }
        const pendingName = `${finalName}-pending-${randomToken()}`
        let pending: Cache
        try {
            pending = await caches.open(pendingName)
        } catch (error) {
            throw this.cacheStorageError(error)
        }
        let promoted = false
        try {
            for (const entry of entries) {
                const data = buffers.get(entry.key)
                if (!data) throw new VoiceModelError('manifest', `Missing downloaded asset ${entry.key}.`)
                await pending.put(
                    entry.url,
                    new Response(data.slice(0), {
                        headers: {
                            'content-type': 'application/octet-stream',
                            'content-length': String(data.byteLength),
                            'x-voice-sha256': entry.descriptor.sha256,
                        },
                    }),
                )
            }
            const marker: CacheMarker = {
                version: resolved.model.version,
                modelId: resolved.id,
                complete: true,
                files: entries.map((entry) => entry.key),
                digests: Object.fromEntries(
                    entries.map((entry) => [entry.key, entry.descriptor.sha256.toLowerCase()]),
                ),
            }
            await pending.put(
                this.markerUrl(resolved),
                new Response(JSON.stringify(marker), { headers: { 'content-type': 'application/json' } }),
            )

            // Cache Storage has no rename operation. Copy only after every
            // pending entry has been verified. A marker is written last, so a
            // crash during this copy is detected as incomplete on next boot.
            const final = await caches.open(finalName)
            // Identical pinned bytes remain valid throughout repairs, even on quota failure.
            // A previously absent marker is only created after the complete promotion.
            for (const entry of entries) {
                const response = await pending.match(entry.url)
                if (!response) throw new VoiceModelError('storage', 'Staged model asset was evicted.')
                await final.put(entry.url, response)
            }
            const markerResponse = await pending.match(this.markerUrl(resolved))
            if (!markerResponse) throw new VoiceModelError('storage', 'Staged model marker was evicted.')
            await final.put(this.markerUrl(resolved), markerResponse)
            promoted = true
        } catch (error) {
            throw this.cacheStorageError(error)
        } finally {
            try {
                await caches.delete(pendingName)
            } catch {
                // A failed cleanup must not hide the original install result.
            }
        }
        if (promoted) await this.pruneOlderCaches(resolved, existingCacheNames)
    }

    private async openCache(resolved: ResolvedModel): Promise<Cache> {
        try {
            return await caches.open(this.cacheName(resolved))
        } catch (error) {
            throw this.cacheStorageError(error)
        }
    }

    private cacheName(resolved: ResolvedModel): string {
        return `${this.cachePrefix}-${encodeURIComponent(resolved.id)}-${encodeURIComponent(resolved.model.version)}`
    }

    private markerUrl(resolved: ResolvedModel): string {
        return `${this.root}__voice_input_cache_marker__/${encodeURIComponent(resolved.id)}/${encodeURIComponent(resolved.model.version)}`
    }

    private modelUrl(resolved: ResolvedModel, descriptor: AssetDescriptor): string {
        this.safeDescriptor(descriptor)
        return this.assetUrl(
            `models/${encodeURIComponent(resolved.id)}/${encodeURIComponent(resolved.model.version)}/${descriptor.file}`,
        )
    }

    private assetUrl(file: string): string {
        if (!SAFE_FILE.test(file)) throw new VoiceModelError('manifest', `Unsafe asset path ${file}.`)
        const value = new URL(file, this.root).toString()
        this.assertOrigin(value)
        return value
    }

    private normaliseBaseUrl(value: string): string {
        if (!value || typeof value !== 'string')
            throw new VoiceModelError('manifest', 'Voice asset base URL is missing.')
        const base = new URL(value, this.locationBase()).toString()
        this.assertOrigin(base)
        return base.endsWith('/') ? base : `${base}/`
    }

    private locationBase(): string {
        const location = (globalThis as { location?: Location }).location
        return location?.href ?? 'http://localhost/'
    }

    private assertOrigin(url: string): void {
        const current = (globalThis as { location?: Location }).location
        if (current && new URL(url).origin !== current.origin)
            throw new VoiceModelError('security', 'External voice assets are disabled.')
        // Node-side callers have no page origin. Treat the documented test
        // origin as the local origin, which keeps arbitrary CDN URLs rejected
        if (!current && new URL(url).origin !== 'http://localhost')
            throw new VoiceModelError('security', 'External voice assets are disabled.')
    }

    private safeDescriptor(descriptor: AssetDescriptor): AssetDescriptor {
        if (
            !descriptor ||
            !SAFE_FILE.test(descriptor.file) ||
            !Number.isSafeInteger(descriptor.bytes) ||
            descriptor.bytes < 0 ||
            !SHA256.test(descriptor.sha256)
        )
            throw new VoiceModelError('manifest', 'Invalid voice asset manifest.')
        return descriptor
    }

    private cacheAvailable(): boolean {
        return typeof caches !== 'undefined' && typeof caches.open === 'function'
    }

    private cacheStorageError(error: unknown): VoiceModelError {
        if (error instanceof VoiceModelError) return error
        const name =
            typeof error === 'object' && error !== null && 'name' in error
                ? String((error as { name?: unknown }).name)
                : ''
        if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED')
            return new VoiceModelError('storage', 'Insufficient storage for a verified copy.', error)
        return new VoiceModelError('unsupported', 'Cache Storage is unavailable.', error)
    }

    private async readMarker(cache: Cache, resolved: ResolvedModel): Promise<CacheMarker | null> {
        return this.parseMarker(await cache.match(this.markerUrl(resolved)))
    }

    private async parseMarker(response: Response | undefined): Promise<CacheMarker | null> {
        if (!response) return null
        try {
            const marker = (await response.json()) as CacheMarker
            return marker &&
                Array.isArray(marker.files) &&
                marker.complete === true &&
                typeof marker.version === 'string' &&
                typeof marker.modelId === 'string' &&
                !!marker.digests &&
                typeof marker.digests === 'object'
                ? marker
                : null
        } catch {
            return null
        }
    }

    private async hasAnyEntry(cache: Cache, entries: Array<{ url: string }>): Promise<boolean> {
        for (const entry of entries) if (await cache.match(entry.url)) return true
        return false
    }

    private async cachedBytes(cache: Cache, entries: Array<{ url: string }>): Promise<number> {
        let bytes = 0
        for (const entry of entries) {
            const response = await cache.match(entry.url)
            const value = response?.headers.get('content-length')
            if (value) bytes += Number(value)
        }
        return Number.isFinite(bytes) ? bytes : 0
    }

    private markerMatches(
        marker: CacheMarker,
        entries: Array<{ key: string; descriptor: AssetDescriptor }>,
    ): boolean {
        return entries.every(
            (entry) =>
                marker.files.includes(entry.key) &&
                String(marker.digests?.[entry.key]).toLowerCase() === entry.descriptor.sha256.toLowerCase(),
        )
    }

    private async hasOlderCache(resolved: ResolvedModel): Promise<boolean> {
        const names = await caches.keys()
        const prefix = `${this.cachePrefix}-${encodeURIComponent(resolved.id)}-`
        return names.some(
            (name) =>
                name.startsWith(prefix) && !name.includes('-pending-') && name !== this.cacheName(resolved),
        )
    }

    private async deleteMatchingCaches(prefix: string): Promise<void> {
        const names = await caches.keys()
        await Promise.all(names.filter((name) => name.startsWith(prefix)).map((name) => caches.delete(name)))
    }

    /** Remove only complete, older caches owned by this model namespace. */
    private async pruneOlderCaches(resolved: ResolvedModel, candidates?: string[]): Promise<void> {
        const current = this.cacheName(resolved)
        const prefix = `${this.cachePrefix}-`
        let names: string[]
        try {
            names = (await caches.keys()).filter((name) => !candidates || candidates.includes(name))
        } catch {
            return
        }
        const markerPrefix = `${this.root}__voice_input_cache_marker__/`
        await Promise.all(
            names
                .filter((name) => name.startsWith(prefix) && name !== current && !name.includes('-pending-'))
                .map(async (name) => {
                    try {
                        const cache = await caches.open(name)
                        if (typeof cache.keys !== 'function') return
                        // Multiple applications on one origin can share a revision cache.
                        // Retain the entire cache if any other root still owns a marker.
                        const markers = (await cache.keys())
                            .map((request) => (typeof request === 'string' ? request : request.url))
                            .filter((url) => url.includes('/__voice_input_cache_marker__/'))
                        if (markers.length !== 1 || !markers[0].startsWith(markerPrefix)) return
                        const marker = await this.parseMarker(await cache.match(markers[0]))
                        if (
                            !marker?.complete ||
                            marker.modelId !== resolved.id ||
                            marker.version === resolved.model.version
                        )
                            return
                        const suffix =
                            encodeURIComponent(marker.modelId) + '-' + encodeURIComponent(marker.version)
                        if (name === prefix + suffix) await caches.delete(name)
                    } catch {
                        // Cache cleanup is best effort. A verified new cache is usable
                        // even when a browser refuses to enumerate or delete an old one.
                    }
                }),
        )
    }

    private throwIfAborted(signal?: AbortSignal): void {
        if (signal?.aborted) throw new VoiceModelError('aborted', 'Model loading was cancelled.')
    }
}

export async function sha256(data: ArrayBuffer): Promise<string> {
    const subtle = globalThis.crypto?.subtle
    if (!subtle) throw new VoiceModelError('unsupported', 'This browser does not provide SubtleCrypto.')
    const digest = await subtle.digest('SHA-256', data)
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function randomToken(): string {
    const bytes = new Uint8Array(12)
    if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes)
    else for (let index = 0; index < bytes.length; index++) bytes[index] = Math.floor(Math.random() * 256)
    return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('')
}
