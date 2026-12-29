import { afterEach, describe, expect, it, vi } from 'vitest'
import { ModelManager, VoiceModelError, sha256 } from '../../resources/js/models/ModelManager'
import type { AssetManifest } from '../../resources/js/models/ModelManager'

class MemoryCache {
    private entries = new Map<string, Response>()
    private key(value: string | Request) {
        return typeof value === 'string' ? value : value.url
    }
    async match(key: string | Request) {
        return this.entries.get(this.key(key))?.clone()
    }
    async put(key: string | Request, value: Response) {
        this.entries.set(this.key(key), value.clone())
    }
    async delete(key: string | Request) {
        return this.entries.delete(this.key(key))
    }
    async keys() {
        return [...this.entries.keys()].map((key) => new Request(key))
    }
}

class MemoryCaches {
    readonly stores = new Map<string, MemoryCache>()
    async open(name: string) {
        const cache = this.stores.get(name) ?? new MemoryCache()
        this.stores.set(name, cache)
        return cache
    }
    async keys() {
        return [...this.stores.keys()]
    }
    async delete(name: string) {
        return this.stores.delete(name)
    }
}

const data = (byte: number) => new Uint8Array([byte]).buffer

async function manifest(): Promise<AssetManifest> {
    const assets = {
        wasm: data(1),
        worker: data(2),
        worklet: data(3),
        model: data(4),
        vad: data(5),
    }
    const descriptor = async (file: string, bytes: ArrayBuffer) => ({
        file,
        bytes: bytes.byteLength,
        sha256: await sha256(bytes),
    })
    return {
        revision: 'r1',
        models: {
            ar: {
                version: 'r1',
                languages: ['ar'],
                model: await descriptor('ar.tzf.gz', assets.model),
                vad: await descriptor('silero_vad.onnx.gz', assets.vad),
            },
        },
        assets: {
            wasm: await descriptor('voice.wasm', assets.wasm),
            worker: await descriptor('voice-worker.js', assets.worker),
            worklet: await descriptor('voice-worklet.js', assets.worklet),
            js: await descriptor('voice-input.js', data(8)),
            css: await descriptor('voice-input.css', data(9)),
        },
    }
}

function responses() {
    const files = new Map<string, ArrayBuffer>([
        ['voice.wasm', data(1)],
        ['voice-worker.js', data(2)],
        ['voice-worklet.js', data(3)],
        ['ar.tzf.gz', data(4)],
        ['silero_vad.onnx.gz', data(5)],
        ['tinylid.bin.gz', data(6)],
    ])
    return vi.fn(async (url: string) => {
        const name = String(url).split('/').pop()!
        const bytes = files.get(name)
        if (!bytes) return new Response('missing', { status: 404 })
        return new Response(bytes.slice(0), { status: 200 })
    })
}

describe('ModelManager', () => {
    afterEach(() => {
        vi.restoreAllMocks()
        vi.unstubAllGlobals()
        Reflect.deleteProperty(globalThis, 'caches')
    })

    it('maps Arabic locale tags to the pinned Arabic model', async () => {
        const value = await manifest()
        const manager = new ModelManager({ baseUrl: '/vendor/voice/', manifest: value, language: 'ar' })
        for (const tag of ['ar-XX', 'AR_xx', 'ar-Arab-XX', 'ar-XX-u-nu-arab'])
            expect(manager.resolve(tag)).toMatchObject({ id: 'ar', language: 'ar' })
        expect(manager.resolve('ar')).toMatchObject({ id: 'ar', language: 'ar' })
    })

    it('verifies and caches language detection weights alongside a speech model', async () => {
        const value = await manifest()
        value.models.ar.lid = { file: 'tinylid.bin.gz', bytes: 1, sha256: await sha256(data(6)) }
        vi.stubGlobal('caches', new MemoryCaches())
        const request = responses()
        vi.stubGlobal('fetch', request)
        const manager = new ModelManager({ baseUrl: '/vendor/voice/', manifest: value })
        expect((await manager.load('ar')).lid).toEqual(data(6))
        expect((await manager.check('ar')).status).toBe('ready')
        expect((await manager.load('ar')).lid).toEqual(data(6))
        expect(request).toHaveBeenCalledTimes(6)
        value.models.ar.lid.sha256 = await sha256(data(9))
        await expect(manager.load('ar', { force: true })).rejects.toMatchObject({ code: 'integrity' })
    })

    it('reports missing without downloading', async () => {
        const value = await manifest()
        Object.defineProperty(globalThis, 'caches', { configurable: true, value: new MemoryCaches() })
        const request = vi.fn()
        vi.stubGlobal('fetch', request)
        const manager = new ModelManager({ baseUrl: '/vendor/voice/', manifest: value })
        expect(await manager.check('ar')).toMatchObject({ status: 'missing', bytes: 0 })
        expect(request).not.toHaveBeenCalled()
    })

    it('keeps an unavailable language distinct from an unsupported browser', async () => {
        const manager = new ModelManager({ baseUrl: '/vendor/voice/', manifest: await manifest() })

        expect(() => manager.resolve('en')).toThrowError(
            expect.objectContaining({ code: 'languageUnsupported' }),
        )
        expect(await manager.check('en')).toMatchObject({ status: 'unsupported' })
    })

    it('streams, verifies and reuses a versioned cache', async () => {
        const value = await manifest()
        Object.defineProperty(globalThis, 'caches', { configurable: true, value: new MemoryCaches() })
        const request = responses()
        vi.stubGlobal('fetch', request)
        const manager = new ModelManager({ baseUrl: '/vendor/voice/', manifest: value })
        const progress: number[] = []
        const first = await manager.load('ar', { onProgress: (loaded) => progress.push(loaded) })
        expect(new Uint8Array(first.model)[0]).toBe(4)
        expect(request).toHaveBeenCalledTimes(5)
        expect(progress.at(-1)).toBe(5)
        expect((await manager.check('ar')).status).toBe('ready')
        await manager.load('ar')
        expect(request).toHaveBeenCalledTimes(5)
    })

    it.each([404, 410])('reports an unavailable server asset as missing for HTTP %i', async (status) => {
        const value = await manifest()
        vi.stubGlobal('fetch', vi.fn(async () => new Response('missing', { status })))
        const manager = new ModelManager({ baseUrl: '/vendor/voice/', manifest: value })

        await expect(manager.load('ar', { cache: false })).rejects.toMatchObject({
            name: 'VoiceInputModelError',
            code: 'missingAsset',
        })
    })

    it('keeps server failures distinct from missing assets and integrity failures', async () => {
        const value = await manifest()
        const request = vi.fn(async () => new Response('server error', { status: 503 }))
        vi.stubGlobal('fetch', request)
        const manager = new ModelManager({ baseUrl: '/vendor/voice/', manifest: value })

        await expect(manager.load('ar', { cache: false })).rejects.toMatchObject({ code: 'network' })

        request.mockImplementation(async () => {
            throw new TypeError('network down')
        })
        await expect(manager.load('ar', { cache: false, force: true })).rejects.toMatchObject({ code: 'network' })
    })

    it('repairs a changed worker by reusing independently verified cached assets', async () => {
        const storage = new MemoryCaches()
        Object.defineProperty(globalThis, 'caches', { configurable: true, value: storage })
        const original = await manifest()
        const oldRequest = responses()
        vi.stubGlobal('fetch', oldRequest)
        await new ModelManager({ baseUrl: '/vendor/voice/', manifest: original }).load('ar')

        const updated = structuredClone(original)
        const replacement = data(6)
        updated.assets!.worker = {
            file: 'voice-worker.js',
            bytes: replacement.byteLength,
            sha256: await sha256(replacement),
        }
        const request = vi.fn(async (url: string) => {
            if (url.endsWith('voice-worker.js')) return new Response(replacement.slice(0), { status: 200 })
            return oldRequest(url)
        })
        vi.stubGlobal('fetch', request)
        const loaded = await new ModelManager({ baseUrl: '/vendor/voice/', manifest: updated }).load('ar')
        expect(new Uint8Array(loaded.worker)[0]).toBe(6)
        expect(request).toHaveBeenCalledTimes(1)
        expect(request.mock.calls[0][0]).toMatch(/voice-worker\.js$/u)
        expect(
            (await new ModelManager({ baseUrl: '/vendor/voice/', manifest: updated }).check('ar')).status,
        ).toBe('ready')
    })

    it('reuses verified cached assets when an optional model asset is added', async () => {
        const storage = new MemoryCaches()
        Object.defineProperty(globalThis, 'caches', { configurable: true, value: storage })
        const original = await manifest()
        vi.stubGlobal('fetch', responses())
        await new ModelManager({ baseUrl: '/vendor/voice/', manifest: original }).load('ar')

        const updated = structuredClone(original)
        updated.models.ar.lid = { file: 'tinylid.bin.gz', bytes: 1, sha256: await sha256(data(6)) }
        const request = responses()
        vi.stubGlobal('fetch', request)
        const loaded = await new ModelManager({ baseUrl: '/vendor/voice/', manifest: updated }).load('ar')

        expect(loaded.lid).toEqual(data(6))
        expect(request).toHaveBeenCalledTimes(1)
        expect(request.mock.calls[0][0]).toMatch(/tinylid\.bin\.gz$/u)
        expect(
            (await new ModelManager({ baseUrl: '/vendor/voice/', manifest: updated }).check('ar')).status,
        ).toBe('ready')
    })

    it('redownloads a corrupted reusable asset while retaining verified siblings', async () => {
        const storage = new MemoryCaches()
        Object.defineProperty(globalThis, 'caches', { configurable: true, value: storage })
        const original = await manifest()
        vi.stubGlobal('fetch', responses())
        await new ModelManager({ baseUrl: '/vendor/voice/', manifest: original }).load('ar')
        const cache = await storage.open('filament-voice-input-ar-r1')
        await cache.put('http://localhost/vendor/voice/voice-worklet.js', new Response(data(99)))

        const updated = structuredClone(original)
        const replacement = data(6)
        updated.assets!.worker = {
            file: 'voice-worker.js',
            bytes: replacement.byteLength,
            sha256: await sha256(replacement),
        }
        const request = vi.fn(async (url: string) => {
            if (url.endsWith('voice-worker.js')) return new Response(replacement.slice(0), { status: 200 })
            if (url.endsWith('voice-worklet.js')) return new Response(data(3), { status: 200 })
            return responses()(url)
        })
        vi.stubGlobal('fetch', request)
        await new ModelManager({ baseUrl: '/vendor/voice/', manifest: updated }).load('ar')
        expect(request.mock.calls.filter(([url]) => url.endsWith('voice-worker.js'))).toHaveLength(1)
        expect(request.mock.calls.filter(([url]) => url.endsWith('voice-worklet.js'))).toHaveLength(1)
        expect(request).toHaveBeenCalledTimes(2)
    })

    it('reports bytes left by an interrupted installation without trusting an incomplete cache', async () => {
        const storage = new MemoryCaches()
        vi.stubGlobal('caches', storage)
        vi.stubGlobal('fetch', responses())
        const manager = new ModelManager({ baseUrl: '/vendor/voice/', manifest: await manifest() })
        await manager.load('ar')
        const cache = await storage.open((await storage.keys())[0])
        const keys = await cache.keys()
        const marker = keys.find((key) => key.url.includes('__voice_input_cache_marker__'))!
        expect(await cache.delete(marker)).toBe(true)
        expect(await manager.check('ar')).toMatchObject({ status: 'corrupted', bytes: 5 })
        await manager.load('ar')
        expect((await manager.check('ar')).status).toBe('ready')
    })

    it('shares progress with concurrent callers and gives each caller its own buffers', async () => {
        const value = await manifest()
        vi.stubGlobal('fetch', responses())
        const manager = new ModelManager({ baseUrl: '/vendor/voice/', manifest: value })
        const firstProgress: number[] = []
        const secondProgress: number[] = []
        const [first, second] = await Promise.all([
            manager.load('ar', { cache: false, onProgress: (loaded) => firstProgress.push(loaded) }),
            manager.load('ar-XX', { cache: false, onProgress: (loaded) => secondProgress.push(loaded) }),
        ])
        expect(firstProgress.at(-1)).toBe(5)
        expect(secondProgress.at(-1)).toBe(5)
        structuredClone(first.model, { transfer: [first.model] })
        expect(second.model.byteLength).toBe(1)
    })

    it('lets one shared caller cancel while the other continues, then retries after all cancel', async () => {
        const value = await manifest()
        const request = vi.fn(
            (_url: string, init?: RequestInit) =>
                new Promise<Response>((_resolve, reject) => {
                    const signal = init?.signal
                    if (signal?.aborted) {
                        reject(new DOMException('Aborted', 'AbortError'))
                        return
                    }
                    signal?.addEventListener(
                        'abort',
                        () => reject(new DOMException('Aborted', 'AbortError')),
                        {
                            once: true,
                        },
                    )
                }),
        )
        vi.stubGlobal('fetch', request)
        const manager = new ModelManager({ baseUrl: '/vendor/voice/', manifest: value })
        const firstController = new AbortController()
        const secondController = new AbortController()
        const first = manager.load('ar', { cache: false, signal: firstController.signal })
        const second = manager.load('ar-XX', { cache: false, signal: secondController.signal })
        await new Promise((resolve) => setTimeout(resolve, 0))
        firstController.abort()
        await expect(first).rejects.toMatchObject({ code: 'aborted' })
        expect(request.mock.calls[0]?.[1]?.signal?.aborted).toBe(false)
        secondController.abort()
        await expect(second).rejects.toMatchObject({ code: 'aborted' })
        expect(request.mock.calls[0]?.[1]?.signal?.aborted).toBe(true)

        vi.stubGlobal('fetch', responses())
        const retry = await manager.load('ar', { cache: false })
        expect(new Uint8Array(retry.model)[0]).toBe(4)
    })

    it('keeps the shared request alive when one caller cancels and another succeeds', async () => {
        const value = await manifest()
        let release!: () => void
        const gate = new Promise<void>((resolve) => {
            release = resolve
        })
        const response = responses()
        const request = vi.fn(async (url: string, init?: RequestInit) => {
            await gate
            init?.signal?.throwIfAborted()
            return response(url)
        })
        vi.stubGlobal('fetch', request)
        const manager = new ModelManager({ baseUrl: '/vendor/voice/', manifest: value })
        const firstController = new AbortController()
        const secondController = new AbortController()
        const first = manager.load('ar', { cache: false, signal: firstController.signal })
        const second = manager.load('ar-XX', { cache: false, signal: secondController.signal })
        await new Promise((resolve) => setTimeout(resolve, 0))
        firstController.abort()
        await expect(first).rejects.toMatchObject({ code: 'aborted' })
        expect(request.mock.calls[0]?.[1]?.signal?.aborted).toBe(false)
        release()
        const assets = await second
        expect(new Uint8Array(assets.model)[0]).toBe(4)
        expect(request).toHaveBeenCalledTimes(5)
    })

    it('does not join cache or force operations with incompatible callers', async () => {
        const value = await manifest()
        Object.defineProperty(globalThis, 'caches', { configurable: true, value: new MemoryCaches() })
        const request = responses()
        vi.stubGlobal('fetch', request)
        const manager = new ModelManager({ baseUrl: '/vendor/voice/', manifest: value })
        await Promise.all([manager.load('ar'), manager.load('ar', { force: true })])
        expect(request).toHaveBeenCalledTimes(10)
    })

    it('does not leave a usable cache after an integrity failure', async () => {
        const value = await manifest()
        Object.defineProperty(globalThis, 'caches', { configurable: true, value: new MemoryCaches() })
        const request = responses()
        request.mockImplementationOnce(async () => new Response(data(99)))
        vi.stubGlobal('fetch', request)
        const manager = new ModelManager({ baseUrl: '/vendor/voice/', manifest: value })
        await expect(manager.load('ar')).rejects.toMatchObject({
            name: 'VoiceInputModelError',
            code: 'integrity',
        })
        expect((await manager.check('ar')).status).toBe('missing')
    })

    it('keeps an earlier verified model usable after a failed version change', async () => {
        vi.stubGlobal('caches', new MemoryCaches())
        const request = responses()
        vi.stubGlobal('fetch', request)
        const value = await manifest()
        const old = new ModelManager({ baseUrl: '/voice/', manifest: value })
        await old.load()
        const newer = structuredClone(value)
        newer.models.ar.version = 'r2'
        const next = new ModelManager({ baseUrl: '/voice/', manifest: newer })
        expect((await next.check()).status).toBe('outdated')
        request.mockImplementationOnce(async () => new Response('offline', { status: 503 }))
        await expect(next.load()).rejects.toMatchObject({ code: 'network' })
        expect((await old.check()).status).toBe('ready')
        await next.load()
        expect((await next.check()).status).toBe('ready')
        await next.remove()
        expect((await old.check()).status).toBe('missing')
        await next.clear()
        expect((await old.check()).status).toBe('missing')
    })

    it('prunes only the previous same-root model cache after a complete upgrade', async () => {
        vi.stubGlobal('caches', new MemoryCaches())
        const request = responses()
        vi.stubGlobal('fetch', request)
        const value = await manifest()
        const withEnglish = structuredClone(value)
        withEnglish.models.en = { ...structuredClone(value.models.ar), languages: ['en'] }
        const old = new ModelManager({ baseUrl: '/voice/', manifest: withEnglish })
        await old.load('ar')
        await old.load('en')

        const newer = structuredClone(withEnglish)
        newer.models.ar.version = 'r2'
        const upgraded = new ModelManager({ baseUrl: '/voice/', manifest: newer })
        await upgraded.load('ar')
        const names = await caches.keys()
        expect(names).toContain('filament-voice-input-ar-r2')
        expect(names).not.toContain('filament-voice-input-ar-r1')
        expect(names).toContain('filament-voice-input-en-r1')
    })

    it('keeps Arabic and English caches independent and clears only the selected model', async () => {
        vi.stubGlobal('caches', new MemoryCaches())
        vi.stubGlobal('fetch', responses())
        const value = await manifest()
        value.models.en = { ...structuredClone(value.models.ar), languages: ['en'] }
        const manager = new ModelManager({ baseUrl: '/voice/', manifest: value })

        await Promise.all([manager.load('ar'), manager.load('en')])

        expect((await manager.check('ar')).status).toBe('ready')
        expect((await manager.check('en')).status).toBe('ready')
        expect(await caches.keys()).toEqual(
            expect.arrayContaining(['filament-voice-input-ar-r1', 'filament-voice-input-en-r1']),
        )

        await manager.clear('en')

        expect((await manager.check('ar')).status).toBe('ready')
        expect((await manager.check('en')).status).toBe('missing')
    })

    it('clears older installed revisions of just the selected language after an upgrade', async () => {
        vi.stubGlobal('caches', new MemoryCaches())
        vi.stubGlobal('fetch', responses())
        const value = await manifest()
        value.models.en = { ...structuredClone(value.models.ar), languages: ['en'] }
        const installed = new ModelManager({ baseUrl: '/voice/', manifest: value })
        await installed.load('ar')
        await installed.load('en')
        const next = structuredClone(value)
        next.models.en.version = 'r2'
        const manager = new ModelManager({ baseUrl: '/voice/', manifest: next })
        expect((await manager.check('en')).status).toBe('outdated')
        await manager.clear('en')
        expect((await installed.check('ar')).status).toBe('ready')
        expect((await installed.check('en')).status).toBe('missing')
    })

    it('does not prune a complete cache from another asset root', async () => {
        vi.stubGlobal('caches', new MemoryCaches())
        const request = responses()
        vi.stubGlobal('fetch', request)
        const value = await manifest()
        await new ModelManager({ baseUrl: '/other/', manifest: value }).load('ar')

        const newer = structuredClone(value)
        newer.models.ar.version = 'r2'
        await new ModelManager({ baseUrl: '/voice/', manifest: newer }).load('ar')
        const names = await caches.keys()
        expect(names).toContain('filament-voice-input-ar-r1')
        expect(names).toContain('filament-voice-input-ar-r2')
    })

    it('preserves the other application’s offline model when both roots share the same previous revision cache', async () => {
        vi.stubGlobal('caches', new MemoryCaches())
        vi.stubGlobal('fetch', responses())
        const value = await manifest()
        const other = new ModelManager({ baseUrl: '/other/', manifest: value })
        await other.load('ar')
        await new ModelManager({ baseUrl: '/voice/', manifest: value }).load('ar')
        const newer = structuredClone(value)
        newer.models.ar.version = 'r2'
        await new ModelManager({ baseUrl: '/voice/', manifest: newer }).load('ar')
        expect((await other.check('ar')).status).toBe('ready')
    })

    it('retains the old revision if the browser evicts a staged file during promotion', async () => {
        const storage = new MemoryCaches()
        vi.stubGlobal('caches', storage)
        vi.stubGlobal('fetch', responses())
        const value = await manifest()
        const old = new ModelManager({ baseUrl: '/voice/', manifest: value })
        await old.load('ar')
        const open = storage.open.bind(storage)
        vi.spyOn(storage, 'open').mockImplementation(async (name) => {
            const cache = await open(name)
            if (name.includes('-pending-')) vi.spyOn(cache, 'match').mockResolvedValueOnce(undefined)
            return cache
        })
        const newer = structuredClone(value)
        newer.models.ar.version = 'r2'
        await expect(
            new ModelManager({ baseUrl: '/voice/', manifest: newer }).load('ar'),
        ).rejects.toMatchObject({
            code: 'storage',
        })
        expect((await old.check('ar')).status).toBe('ready')
    })

    it('does not prune a model cache created after the promotion candidate snapshot', async () => {
        const cacheStore = new MemoryCaches()
        vi.stubGlobal('caches', cacheStore)
        const request = responses()
        vi.stubGlobal('fetch', request)
        const value = await manifest()
        await new ModelManager({ baseUrl: '/voice/', manifest: value }).load('ar')

        const originalKeys = cacheStore.keys.bind(cacheStore)
        let keyCalls = 0
        vi.spyOn(cacheStore, 'keys').mockImplementation(async () => {
            keyCalls += 1
            const names = await originalKeys()
            if (keyCalls === 1) {
                const late = await cacheStore.open('filament-voice-input-ar-r0')
                await late.put(
                    'http://localhost/voice/__voice_input_cache_marker__/ar/r0',
                    new Response(
                        JSON.stringify({
                            version: 'r0',
                            modelId: 'ar',
                            complete: true,
                            files: [],
                            digests: {},
                        }),
                    ),
                )
            }
            return names
        })

        const newer = structuredClone(value)
        newer.models.ar.version = 'r2'
        await new ModelManager({ baseUrl: '/voice/', manifest: newer }).load('ar')
        expect(await cacheStore.keys()).toContain('filament-voice-input-ar-r0')
    })

    it('keeps a successful promotion when cache enumeration fails during cleanup', async () => {
        const cacheStore = new MemoryCaches()
        vi.stubGlobal('caches', cacheStore)
        vi.stubGlobal('fetch', responses())
        const originalKeys = cacheStore.keys.bind(cacheStore)
        let keyCalls = 0
        vi.spyOn(cacheStore, 'keys').mockImplementation(async () => {
            keyCalls += 1
            if (keyCalls > 1) throw new Error('enumeration unavailable')
            return originalKeys()
        })
        const manager = new ModelManager({ baseUrl: '/voice/', manifest: await manifest() })
        await expect(manager.load('ar')).resolves.toBeDefined()
    })

    it('reports insufficient space without publishing an incomplete cache', async () => {
        vi.stubGlobal('caches', new MemoryCaches())
        vi.stubGlobal('navigator', { storage: { estimate: async () => ({ usage: 8, quota: 10 }) } })
        vi.stubGlobal('fetch', responses())
        const manager = new ModelManager({ baseUrl: '/voice/', manifest: await manifest() })
        await expect(manager.load()).rejects.toMatchObject({ code: 'storage' })
        expect((await manager.check()).status).toBe('missing')
    })

    it('supports cancellation without turning it into a network error', async () => {
        const value = await manifest()
        vi.stubGlobal(
            'fetch',
            vi.fn(() => new Promise<Response>(() => undefined)),
        )
        const manager = new ModelManager({ baseUrl: '/vendor/voice/', manifest: value })
        const controller = new AbortController()
        const pending = manager.load('ar', { cache: false, signal: controller.signal })
        controller.abort()
        await expect(pending).rejects.toMatchObject({ code: 'aborted' })
    })

    it('rejects external assets in enterprise mode', async () => {
        const value = await manifest()
        expect(
            () => new ModelManager({ baseUrl: 'https://cdn.example.test/voice/', manifest: value }),
        ).toThrow(VoiceModelError)
    })
})

it('shares one download across callers without sharing transferable buffers', async () => {
    const request = responses()
    vi.stubGlobal('fetch', request)
    const manager = new ModelManager({ baseUrl: '/voice', manifest: await manifest() })
    const [a, b] = await Promise.all([
        manager.load('ar', { cache: false }),
        manager.load('ar-XX', { cache: false }),
    ])
    expect(request).toHaveBeenCalledTimes(5)
    structuredClone(a.model, { transfer: [a.model] })
    expect(b.model.byteLength).toBe(1)
    vi.unstubAllGlobals()
})

describe('download timeouts and partial cache removal', () => {
    afterEach(() => {
        vi.unstubAllGlobals()
        vi.useRealTimers()
    })

    it('aborts a stalled HTTP transfer and permits a fresh attempt', async () => {
        const manager = new ModelManager({ baseUrl: '/vendor/voice/', manifest: await manifest() })
        vi.useFakeTimers()
        const stalled = vi.fn(
            (_url: string, init: RequestInit) =>
                new Promise<Response>((_resolve, reject) =>
                    init.signal?.addEventListener('abort', () =>
                        reject(new DOMException('timeout', 'AbortError')),
                    ),
                ),
        )
        vi.stubGlobal('fetch', stalled)
        const failure = expect(manager.load('ar', { cache: false })).rejects.toMatchObject({
            code: 'timeout',
        })
        await vi.advanceTimersByTimeAsync(120_001)
        await failure
        expect(stalled.mock.calls[0][1].signal?.aborted).toBe(true)
        vi.stubGlobal('fetch', responses())
        await expect(manager.load('ar', { cache: false })).resolves.toHaveProperty('model')
    })

    it('tolerates a rejected estimate and only removes matching staging caches', async () => {
        const storage = new MemoryCaches()
        vi.stubGlobal('caches', storage)
        vi.stubGlobal('navigator', {
            storage: {
                estimate: async () => {
                    throw new Error('unavailable')
                },
            },
        })
        vi.stubGlobal('fetch', responses())
        const manager = new ModelManager({ baseUrl: '/vendor/voice/', manifest: await manifest() })
        await manager.load('ar')
        const [key] = await storage.keys()
        await storage.open(key + '-pending-orphan')
        await storage.open('other-app-pending-keep')
        await manager.remove('ar')
        expect(await storage.keys()).toEqual(['other-app-pending-keep'])
    })
})

describe('parallel verified downloads', () => {
    afterEach(() => vi.unstubAllGlobals())

    it('starts all five requests before any reply and aggregates out-of-order progress', async () => {
        const manager = new ModelManager({ baseUrl: '/voice/', manifest: await manifest() })
        const serve = responses()
        const jobs = Array.from({ length: 5 }, () => Promise.withResolvers<void>())
        let started = 0
        const progress: number[] = []
        vi.stubGlobal('fetch', async (url: string) => {
            await jobs[started++].promise
            return serve(url)
        })
        const result = manager.load('ar', { cache: false, onProgress: (n) => progress.push(n) })
        await new Promise((resolve) => setTimeout(resolve, 0))
        expect(started).toBe(5)
        for (const index of [2, 1, 4, 0, 3]) jobs[index].resolve()
        await result
        expect(progress).toEqual([...progress].sort((a, b) => a - b))
        expect(progress.at(-1)).toBe(5)
    })

    it('aborts every unfinished sibling while preserving the original integrity error', async () => {
        const manager = new ModelManager({ baseUrl: '/voice/', manifest: await manifest() })
        const siblings: AbortSignal[] = []
        vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
            if (url.endsWith('voice.wasm')) return Promise.resolve(new Response(data(99)))
            const signal = init.signal!
            siblings.push(signal)
            return new Promise<Response>((_resolve, reject) =>
                signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
            )
        })
        await expect(manager.load('ar', { cache: false })).rejects.toMatchObject({ code: 'integrity' })
        expect(siblings.map((signal) => signal.aborted)).toEqual([true, true, true, true])
    })
})

describe('WASM selection', () => {
    afterEach(() => {
        vi.restoreAllMocks()
        vi.unstubAllGlobals()
    })

    async function setupVariant() {
        const value = await manifest()
        value.assets!.wasmRelaxed = { file: 'fast.wasm', bytes: 1, sha256: await sha256(data(6)) }
        const other = responses()
        const request = vi.fn((url: string) =>
            url.endsWith('fast.wasm') ? Promise.resolve(new Response(data(6))) : other(url),
        )
        vi.stubGlobal('caches', new MemoryCaches())
        vi.stubGlobal('fetch', request)
        return { request, manager: new ModelManager({ baseUrl: '/assets/', manifest: value }) }
    }

    it('selects only the verified faster variant on supported browsers', async () => {
        vi.spyOn(WebAssembly, 'validate').mockReturnValue(true)
        const { manager, request } = await setupVariant()
        expect(new Uint8Array((await manager.load()).wasm)[0]).toBe(6)
        expect(request).toHaveBeenCalledTimes(5)
        expect((await manager.check()).status).toBe('ready')
        expect(new Uint8Array((await manager.load()).wasm)[0]).toBe(6)
        expect(request).toHaveBeenCalledTimes(5)
    })

    it('keeps a verified portable bundle usable offline after a browser upgrade', async () => {
        const probe = vi.spyOn(WebAssembly, 'validate').mockReturnValue(false)
        const { manager, request } = await setupVariant()
        expect(new Uint8Array((await manager.load()).wasm)[0]).toBe(1)
        probe.mockReturnValue(true)
        expect((await manager.check()).status).toBe('ready')
        expect(new Uint8Array((await manager.load()).wasm)[0]).toBe(1)
        expect(request).toHaveBeenCalledTimes(5)
        expect(new Uint8Array((await manager.load('ar', { force: true })).wasm)[0]).toBe(6)
    })

    it('retains a cached portable binary on a worker-only update after a browser upgrade', async () => {
        const probe = vi.spyOn(WebAssembly, 'validate').mockReturnValue(false)
        const { manager, request } = await setupVariant()
        await manager.load()
        probe.mockReturnValue(true)
        const next = await manifest()
        next.assets!.wasmRelaxed = { file: 'fast.wasm', bytes: 1, sha256: await sha256(data(6)) }
        next.assets!.worker = { file: 'voice-worker.js', bytes: 1, sha256: await sha256(data(7)) }
        const upgrade = new ModelManager({ baseUrl: '/assets/', manifest: next })
        const network = vi.fn(async (url: string) =>
            url.endsWith('voice-worker.js') ? new Response(data(7)) : request(url),
        )
        vi.stubGlobal('fetch', network)
        expect(new Uint8Array((await upgrade.load()).wasm)[0]).toBe(1)
        expect(network).toHaveBeenCalledTimes(1)
        expect((await upgrade.check()).status).toBe('ready')
    })

    it('uses the portable asset if feature probing is blocked', async () => {
        vi.spyOn(WebAssembly, 'validate').mockImplementation(() => {
            throw new Error('disabled')
        })
        const { manager } = await setupVariant()
        expect(new Uint8Array((await manager.load()).wasm)[0]).toBe(1)
    })
})
