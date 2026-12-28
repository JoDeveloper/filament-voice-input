import { afterEach, describe, expect, it, vi } from 'vitest'
import { OfflineAssetManager } from '../../resources/js/offline/OfflineAssetManager'
import { sha256 } from '../../resources/js/models/ModelManager'
import type { AssetManifest } from '../../resources/js/models/ModelManager'

class MemoryCache {
    private readonly entries = new Map<string, Response>()

    private key(value: string | Request): string {
        return typeof value === 'string' ? value : value.url
    }

    async match(key: string | Request): Promise<Response | undefined> {
        return this.entries.get(this.key(key))?.clone()
    }

    async put(key: string | Request, value: Response): Promise<void> {
        this.entries.set(this.key(key), value.clone())
    }

    async delete(key: string | Request): Promise<boolean> {
        return this.entries.delete(this.key(key))
    }

    async keys(): Promise<Request[]> {
        return [...this.entries.keys()].map((key) => new Request(key))
    }
}

class MemoryCaches {
    readonly stores = new Map<string, MemoryCache>()

    async open(name: string): Promise<MemoryCache> {
        const cache = this.stores.get(name) ?? new MemoryCache()
        this.stores.set(name, cache)
        return cache
    }

    async keys(): Promise<string[]> {
        return [...this.stores.keys()]
    }

    async delete(name: string): Promise<boolean> {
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
        const bytes = files.get(String(url).split('/').pop()!)
        return bytes
            ? new Response(bytes.slice(0), { status: 200 })
            : new Response('missing', { status: 404 })
    })
}

describe('OfflineAssetManager', () => {
    afterEach(() => {
        vi.restoreAllMocks()
        vi.unstubAllGlobals()
        Reflect.deleteProperty(globalThis, 'caches')
    })

    it('exposes install, status, locale model resolution, remove and clear', async () => {
        const storage = new MemoryCaches()
        vi.stubGlobal('caches', storage)
        vi.stubGlobal('fetch', responses())
        const manager = new OfflineAssetManager({
            baseUrl: '/voice/',
            manifest: await manifest(),
            language: 'ar',
        })

        expect(manager.model('ar-SA')).toMatchObject({ id: 'ar', language: 'ar-Gulf' })
        expect((await manager.status()).status).toBe('missing')
        await manager.install('ar-SA')
        expect((await manager.status('ar-Gulf')).status).toBe('ready')
        await manager.remove('ar')
        expect((await manager.status()).status).toBe('missing')
        await manager.install()
        await manager.clear()
        expect((await manager.status()).status).toBe('missing')
    })

    it('reports ready, corrupted, outdated and unsupported cache states', async () => {
        const storage = new MemoryCaches()
        vi.stubGlobal('caches', storage)
        vi.stubGlobal('fetch', responses())
        const value = await manifest()
        const manager = new OfflineAssetManager({ baseUrl: '/voice/', manifest: value })

        await manager.install()
        expect((await manager.status()).status).toBe('ready')
        const cache = await storage.open('filament-voice-input-ar-r1')
        const modelEntry = (await cache.keys()).find((request) => request.url.endsWith('/ar.tzf.gz'))
        expect(modelEntry).toBeDefined()
        await cache.put(modelEntry!, new Response(data(99)))
        expect((await manager.status()).status).toBe('corrupted')

        const newer = structuredClone(value)
        newer.models.ar.version = 'r2'
        const updated = new OfflineAssetManager({ baseUrl: '/voice/', manifest: newer })
        expect((await updated.status()).status).toBe('outdated')

        Reflect.deleteProperty(globalThis, 'caches')
        expect((await updated.status()).status).toBe('unsupported')
    })

    it('honors the configured English default when callers omit a language', async () => {
        vi.stubGlobal('caches', new MemoryCaches())
        vi.stubGlobal('fetch', responses())
        const value = await manifest()
        value.models.en = { ...structuredClone(value.models.ar), languages: ['en'] }
        const manager = new OfflineAssetManager({ baseUrl: '/voice/', manifest: value, language: 'en-GB' })
        expect(manager.model()).toMatchObject({ id: 'en', language: 'en' })
        await manager.install()
        expect((await manager.status()).status).toBe('ready')
        expect((await manager.status('ar')).status).toBe('missing')
        await manager.remove()
        expect((await manager.status()).status).toBe('missing')
    })

    it('keeps each language install and removal independent', async () => {
        const storage = new MemoryCaches()
        vi.stubGlobal('caches', storage)
        vi.stubGlobal('fetch', responses())
        const value = await manifest()
        value.models.en = { ...structuredClone(value.models.ar), languages: ['en'] }
        const manager = new OfflineAssetManager({ baseUrl: '/voice/', manifest: value })

        await Promise.all([manager.install('ar'), manager.install('en')])
        expect((await manager.status('ar')).status).toBe('ready')
        expect((await manager.status('en')).status).toBe('ready')

        await manager.remove('en')
        expect((await manager.status('ar')).status).toBe('ready')
        expect((await manager.status('en')).status).toBe('missing')
    })

    it('survives unavailable cache permission and reports a cache quota failure', async () => {
        const value = await manifest()
        const blocked = {
            open: vi.fn(async () => {
                throw new DOMException('Cache access is blocked', 'SecurityError')
            }),
            keys: vi.fn(async () => []),
            delete: vi.fn(async () => false),
        }
        vi.stubGlobal('caches', blocked)
        vi.stubGlobal('fetch', responses())
        const manager = new OfflineAssetManager({ baseUrl: '/voice/', manifest: value })
        await expect(manager.install()).rejects.toMatchObject({ code: 'unsupported' })
        expect((await manager.status()).status).toBe('unsupported')
        await expect(manager.remove()).resolves.toBeUndefined()
        await expect(manager.clear()).resolves.toBeUndefined()

        const storage = new MemoryCaches()
        vi.stubGlobal('caches', storage)
        vi.stubGlobal('navigator', { storage: { estimate: async () => ({ usage: 9, quota: 10 }) } })
        await expect(manager.install()).rejects.toMatchObject({ code: 'storage' })
        expect((await manager.status()).status).toBe('missing')

        const quotaStorage = new MemoryCaches()
        const open = quotaStorage.open.bind(quotaStorage)
        vi.spyOn(quotaStorage, 'open').mockImplementation(async (name) => {
            const cache = await open(name)
            vi.spyOn(cache, 'put').mockRejectedValue(new DOMException('Quota exceeded', 'QuotaExceededError'))
            return cache
        })
        vi.stubGlobal('caches', quotaStorage)
        vi.stubGlobal('fetch', responses())
        vi.stubGlobal('navigator', { storage: { estimate: async () => ({ usage: 0, quota: 1000 }) } })
        await expect(manager.install()).rejects.toMatchObject({ code: 'storage' })
    })
})
