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

interface CacheMarker {
    version: string
    modelId: string
    complete: true
    files: string[]
    digests: Record<string, string>
}

const EMPTY = new ArrayBuffer(0)
const SHA256 = /^[0-9a-f]{64}$/i
const SAFE_FILE = /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[A-Za-z0-9._/-]+$/

/**
 * Downloads and verifies one TinyASR model at a time per tab. Cache Storage is
 * optional. If it is unavailable, `cache: false` still permits recognition.
 * Model files remain compressed because TinyASR's worker owns decompression.
 */
export class ModelManager {
    private readonly inflight = new Map<string, Promise<LoadedAssets>>()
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

        for (const [id, model] of models) {
            const hit = model.languages.find((item) => item.toLowerCase() === wanted)
            if (hit) return { id, language: hit, model }
        }

        const base = wanted.split('-')[0]
        for (const [id, model] of models) {
            const hit =
                model.languages.find((item) => item.toLowerCase() === base) ??
                (id.toLowerCase() === base ? model.languages[0] : undefined)
            if (hit) return { id, language: hit, model }
        }

        throw new VoiceModelError('unsupported', `No installed model supports “${language}”.`)
    }

    async load(language: string = this.config.language ?? 'ar', options: LoadOptions = {}): Promise<LoadedAssets> {
        const resolved = this.resolve(language)
        const key = `${resolved.id}@${resolved.model.version}`
        const existing = this.inflight.get(key)
        if (existing) return structuredClone(await this.withAbort(existing, options.signal))

        const operation = this.loadResolved(resolved, options)
        this.inflight.set(key, operation)
        try {
            return await this.withAbort(operation, options.signal)
        } finally {
            if (this.inflight.get(key) === operation) this.inflight.delete(key)
        }
    }

    async check(language: string = this.config.language ?? 'ar'): Promise<ModelCheck> {
        let resolved: ResolvedModel
        try {
            resolved = this.resolve(language)
        } catch (error) {
            if (error instanceof VoiceModelError && error.code === 'unsupported')
                return { status: 'unsupported', bytes: 0 }
            throw error
        }
        if (!this.cacheAvailable()) return { status: 'unsupported', bytes: 0, version: resolved.model.version }

        const cache = await this.openCache(resolved)
        const marker = await this.readMarker(cache, resolved)
        const keys = this.entries(resolved)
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
        await caches.delete(cacheName)
        await this.deleteMatchingCaches(`${cacheName}-pending-`)
    }

    async clear(): Promise<void> {
        if (!this.cacheAvailable()) return
        const names = await caches.keys()
        await Promise.all(
            names.filter((name) => name.startsWith(`${this.cachePrefix}-`)).map((name) => caches.delete(name)),
        )
    }

    private async loadResolved(resolved: ResolvedModel, options: LoadOptions): Promise<LoadedAssets> {
        const useCache = options.cache !== false
        if (useCache && !options.force && this.cacheAvailable()) {
            const cached = await this.readCached(resolved)
            if (cached) {
                const total = this.entries(resolved).reduce((sum, entry) => sum + entry.descriptor.bytes, 0)
                options.onProgress?.(total, total)
                return cached
            }
        }

        const descriptors = this.entries(resolved)
        const total = descriptors.reduce((sum, entry) => sum + entry.descriptor.bytes, 0)
        let loaded = 0
        const downloaded = new Map<string, ArrayBuffer>()
        for (const entry of descriptors) {
            const bytes = await this.download(entry.url, entry.descriptor, options.signal, (part) =>
                options.onProgress?.(loaded + part, total, entry.key),
            )
            downloaded.set(entry.key, bytes)
            loaded += bytes.byteLength
            options.onProgress?.(loaded, total, entry.key)
        }
        this.throwIfAborted(options.signal)
        if (useCache && this.cacheAvailable()) await this.storeAtomically(resolved, descriptors, downloaded)
        return {
            wasm: downloaded.get('wasm') ?? EMPTY,
            worker: downloaded.get('worker') ?? EMPTY,
            worklet: downloaded.get('worklet') ?? EMPTY,
            model: downloaded.get('model') ?? EMPTY,
            vad: downloaded.get('vad') ?? EMPTY,
        }
    }

    private entries(resolved: ResolvedModel): Array<{ key: string; url: string; descriptor: AssetDescriptor }> {
        const entries: Array<{ key: string; url: string; descriptor: AssetDescriptor }> = []
        const runtime = this.config.manifest.assets ?? {}
        const addRuntime = (key: RuntimeAssetName) => {
            const descriptor = runtime[key]
            if (!descriptor) throw new VoiceModelError('manifest', 'Required runtime asset missing.')
            entries.push({ key, url: this.assetUrl(descriptor.file), descriptor: this.safeDescriptor(descriptor) })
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

    private async readCached(resolved: ResolvedModel): Promise<LoadedAssets | null> {
        const cache = await this.openCache(resolved)
        const marker = await this.readMarker(cache, resolved)
        const entries = this.entries(resolved)
        if (
            !marker ||
            marker.version !== resolved.model.version ||
            marker.modelId !== resolved.id ||
            !marker.complete ||
            !this.markerMatches(marker, entries)
        )
            return null
        const buffers = new Map<string, ArrayBuffer>()
        for (const entry of entries) {
            const response = await cache.match(entry.url)
            if (!response) return null
            const data = await response.arrayBuffer()
            if (
                data.byteLength !== entry.descriptor.bytes ||
                (await sha256(data)) !== entry.descriptor.sha256.toLowerCase()
            )
                return null
            buffers.set(entry.key, data)
        }
        return {
            wasm: buffers.get('wasm') ?? EMPTY,
            worker: buffers.get('worker') ?? EMPTY,
            worklet: buffers.get('worklet') ?? EMPTY,
            model: buffers.get('model') ?? EMPTY,
            vad: buffers.get('vad') ?? EMPTY,
        }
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
            if (timedOut) throw new VoiceModelError('timeout', `Timed out downloading ${descriptor.file}.`, error)
            throw new VoiceModelError('network', `Could not download ${descriptor.file}.`, error)
        }
        if (!response.ok) {
            clearTimeout(timeout)
            signal?.removeEventListener('abort', cancel)
            throw new VoiceModelError('network', `Could not download ${descriptor.file} (${response.status}).`)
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
            if (timedOut) throw new VoiceModelError('timeout', `Timed out downloading ${descriptor.file}.`, error)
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
        const pendingName = `${finalName}-pending-${randomToken()}`
        const pending = await caches.open(pendingName)
        try {
            for (const entry of entries) {
                const data = buffers.get(entry.key)
                if (!data) throw new VoiceModelError('manifest', `Missing downloaded asset ${entry.key}.`)
                await pending.put(
                    entry.url,
                    new Response(data.slice(0), {
                        headers: {
                            'content-type': 'application/octet-stream',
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
                if (response) await final.put(entry.url, response)
            }
            const markerResponse = await pending.match(this.markerUrl(resolved))
            if (markerResponse) await final.put(this.markerUrl(resolved), markerResponse)
        } finally {
            await caches.delete(pendingName)
        }
    }

    private async openCache(resolved: ResolvedModel): Promise<Cache> {
        return caches.open(this.cacheName(resolved))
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

    private async readMarker(cache: Cache, resolved: ResolvedModel): Promise<CacheMarker | null> {
        const response = await cache.match(this.markerUrl(resolved))
        if (!response) return null
        try {
            const marker = (await response.json()) as CacheMarker
            return marker &&
                Array.isArray(marker.files) &&
                marker.complete === true &&
                typeof marker.version === 'string' &&
                typeof marker.modelId === 'string' &&
                !!marker.digests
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
            (name) => name.startsWith(prefix) && !name.includes('-pending-') && name !== this.cacheName(resolved),
        )
    }

    private async deleteMatchingCaches(prefix: string): Promise<void> {
        const names = await caches.keys()
        await Promise.all(names.filter((name) => name.startsWith(prefix)).map((name) => caches.delete(name)))
    }

    private throwIfAborted(signal?: AbortSignal): void {
        if (signal?.aborted) throw new VoiceModelError('aborted', 'Model loading was cancelled.')
    }

    private async withAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
        if (!signal) return promise
        this.throwIfAborted(signal)
        return new Promise<T>((resolve, reject) => {
            const abort = () => reject(new VoiceModelError('aborted', 'Model loading was cancelled.'))
            signal.addEventListener('abort', abort, { once: true })
            promise.then(
                (value) => {
                    signal.removeEventListener('abort', abort)
                    resolve(value)
                },
                (error) => {
                    signal.removeEventListener('abort', abort)
                    reject(error)
                },
            )
        })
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
