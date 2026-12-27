import { afterEach, describe, expect, it, vi } from 'vitest'
import { ModelManager, VoiceModelError, sha256 } from '../../resources/js/models/ModelManager'
import type { AssetManifest } from '../../resources/js/models/ModelManager'

class MemoryCache {
    private entries = new Map<string, Response>()
    async match(key: string) {
        return this.entries.get(String(key))?.clone()
    }
    async put(key: string, value: Response) {
        this.entries.set(String(key), value.clone())
    }
    async delete(key: string) {
        return this.entries.delete(String(key))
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
                languages: ['ar', 'ar-Gulf'],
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

    it('maps regional Arabic locales to the pinned Arabic model', async () => {
        const value = await manifest()
        const manager = new ModelManager({ baseUrl: '/vendor/voice/', manifest: value, language: 'ar' })
        expect(manager.resolve('ar-SA')).toMatchObject({ id: 'ar', language: 'ar' })
        expect(manager.resolve('ar-Gulf')).toMatchObject({ id: 'ar', language: 'ar-Gulf' })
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

    it('does not leave a usable cache after an integrity failure', async () => {
        const value = await manifest()
        Object.defineProperty(globalThis, 'caches', { configurable: true, value: new MemoryCaches() })
        const request = responses()
        request.mockImplementationOnce(async () => new Response(data(99)))
        vi.stubGlobal('fetch', request)
        const manager = new ModelManager({ baseUrl: '/vendor/voice/', manifest: value })
        await expect(manager.load('ar')).rejects.toMatchObject({ name: 'VoiceInputModelError', code: 'integrity' })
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
        expect((await old.check()).status).toBe('ready')
        await next.clear()
        expect((await old.check()).status).toBe('missing')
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
        expect(() => new ModelManager({ baseUrl: 'https://cdn.example.test/voice/', manifest: value })).toThrow(
            VoiceModelError,
        )
    })
})

it('shares one download across callers without sharing transferable buffers', async () => {
    const request = responses()
    vi.stubGlobal('fetch', request)
    const manager = new ModelManager({ baseUrl: '/voice', manifest: await manifest() })
    const [a, b] = await Promise.all([
        manager.load('ar', { cache: false }),
        manager.load('ar-SA', { cache: false }),
    ])
    expect(request).toHaveBeenCalledTimes(5)
    structuredClone(a.model, { transfer: [a.model] })
    expect(b.model.byteLength).toBe(1)
    vi.unstubAllGlobals()
})
