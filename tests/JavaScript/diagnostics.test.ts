// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { diagnostics, refreshDiagnostics } from '../../resources/js/ui/Diagnostics'

const keys = [
    'diag_title',
    'diag_subtitle',
    'diag_engine',
    'diag_engine_value',
    'diag_model',
    'diag_model_unknown',
    'diag_model_ready',
    'diag_model_missing',
    'diag_model_corrupted',
    'diag_model_outdated',
    'diag_model_unsupported',
    'diag_model_preparing',
    'diag_model_downloading',
    'diag_model_verified',
    'diag_model_removed',
    'diag_model_version',
    'diag_model_size',
    'diag_cache',
    'diag_offline',
    'diag_offline_ready',
    'diag_offline_missing',
    'diag_offline_checking',
    'diag_microphone',
    'diag_microphone_unknown',
    'diag_microphone_granted',
    'diag_microphone_denied',
    'diag_microphone_prompt',
    'diag_microphone_unavailable',
    'diag_browser',
    'diag_browser_supported',
    'diag_browser_unsupported',
    'diag_network',
    'diag_network_online',
    'diag_network_offline',
    'diag_storage',
    'diag_storage_unknown',
    'diag_download',
    'diag_verify',
    'diag_microphone_test',
    'diag_start',
    'diag_remove',
    'diag_retry',
    'diag_clear',
    'diag_progress',
    'diag_success',
    'diag_error',
    'diag_secure_context',
    'diag_privacy',
    'diag_language',
    'diag_language_ar',
    'diag_language_en',
    'missingAsset',
    'offline',
    'download',
    'corrupted',
    'unsupported',
]

function config() {
    return {
        baseUrl: '/',
        locale: 'en',
        messages: Object.fromEntries(keys.map((key) => [key, key])),
        manifest: {
            revision: 'revision-1234567890',
            models: {
                ar: {
                    version: 'model-v1',
                    languages: ['ar'],
                    model: { file: 'ar.tzf.gz', bytes: 31, sha256: 'a'.repeat(64) },
                    vad: { file: 'vad.gz', bytes: 2, sha256: 'b'.repeat(64) },
                },
                en: {
                    version: 'model-en-v1',
                    languages: ['en'],
                    model: { file: 'en.tzf.gz', bytes: 37, sha256: '1'.repeat(64) },
                    vad: { file: 'vad-en.gz', bytes: 3, sha256: '2'.repeat(64) },
                },
            },
            assets: {
                wasm: { file: 'wasm', bytes: 1, sha256: 'c'.repeat(64) },
                worker: { file: 'worker', bytes: 1, sha256: 'd'.repeat(64) },
                worklet: { file: 'worklet', bytes: 1, sha256: 'e'.repeat(64) },
                js: { file: 'js', bytes: 1, sha256: 'f'.repeat(64) },
                css: { file: 'css', bytes: 1, sha256: '0'.repeat(64) },
            },
        },
    }
}

function manager(check: {
    status: 'ready' | 'missing' | 'corrupted' | 'outdated' | 'unsupported'
    bytes: number
}) {
    return {
        resolve: vi.fn((language = 'ar') => {
            const id = language.toLowerCase().startsWith('en') ? 'en' : 'ar'
            return {
                id,
                language: id,
                model: config().manifest.models[id],
            }
        }),
        check: vi.fn(async (language = 'ar') => ({
            ...check,
            version: language.toLowerCase().startsWith('en') ? 'model-en-v1' : 'model-v1',
        })),
        load: vi.fn(
            async (
                _language: string,
                options: {
                    onProgress: (loaded: number, total: number) => void
                    cache?: boolean
                    signal?: AbortSignal
                    force?: boolean
                },
            ) => {
                options.onProgress(1, 2)
                options.onProgress(2, 2)
                return {}
            },
        ),
        remove: vi.fn(async () => {}),
        clear: vi.fn(async () => {}),
    }
}

async function settle(): Promise<void> {
    await Promise.resolve()
    await Promise.resolve()
    await new Promise((resolve) => setTimeout(resolve, 0))
}

function mount(
    model: ReturnType<typeof manager>,
    controller = new AbortController(),
    reset = vi.fn(async () => {}),
    start = vi.fn(),
) {
    const panel = document.createElement('div')
    panel.dataset.voiceDiagnostics = ''
    document.body.append(panel)
    diagnostics(panel, config(), model, controller.signal, start, reset)
    return { panel, controller, reset, start }
}

afterEach(() => {
    document.body.replaceChildren()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
})

describe('public diagnostics panel', () => {
    it('mounts accessible status rows without requesting the microphone or downloading assets', async () => {
        const model = manager({ status: 'missing', bytes: 0 })
        const getUserMedia = vi.fn()
        Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
        const { panel } = mount(model)
        await settle()

        expect(panel.querySelector('[role="status"]')).not.toBeNull()
        expect(panel.querySelector('[aria-live="polite"]')).not.toBeNull()
        expect(panel.querySelectorAll('button[data-voice-action]')).toHaveLength(7)
        expect(panel.querySelector('progress')?.hidden).toBe(true)
        expect(model.load).not.toHaveBeenCalled()
        expect(getUserMedia).not.toHaveBeenCalled()
        expect(panel.querySelector('[data-voice-diagnostic="model"] dd')?.textContent).toBe(
            'diag_model_missing',
        )
        expect(panel.querySelector('[data-voice-diagnostic="cache"] dd')?.textContent).toBe(
            'diag_storage_unknown',
        )
    })

    it('waits for a verified cache before announcing model readiness and exposes real progress', async () => {
        const model = manager({ status: 'missing', bytes: 0 })
        let release!: () => void
        const gate = new Promise<void>((resolve) => {
            release = resolve
        })
        model.load.mockImplementationOnce(async (_language, options) => {
            options.onProgress(31, 100)
            await gate
            options.onProgress(100, 100)
            return {}
        })
        const { panel, reset } = mount(model)
        await settle()
        const retry = panel.querySelector<HTMLButtonElement>('[data-voice-action="retry"]')!
        retry.click()
        await settle()
        expect(reset).toHaveBeenCalledOnce()
        expect(model.load).toHaveBeenCalledOnce()
        expect(panel.querySelector('progress')?.hidden).toBe(false)
        expect((panel.querySelector('progress') as HTMLProgressElement).value).toBeCloseTo(0.31)
        expect(panel.querySelector('.fi-voice-diagnostics__progress-label')?.textContent).toBe(
            'diag_progress',
        )
        expect(panel.querySelector('[role="status"]')?.textContent).toBe('diag_model_preparing')

        release()
        await settle()
        expect(panel.querySelector('progress')?.hidden).toBe(true)
        expect(panel.querySelector('[role="status"]')?.textContent).toBe('diag_model_missing')

        model.check.mockResolvedValue({ status: 'ready', bytes: 42, version: 'model-v1' })
        await refreshDiagnostics(panel)
        expect(panel.querySelector('[data-voice-diagnostic="model"] dd')?.textContent).toBe(
            'diag_model_ready',
        )
        expect(panel.querySelector('[data-voice-diagnostic="cache"] dd')?.textContent).toBe('42 B')
    })

    it('retries the download, removes the cache and refreshes after direct model-ready events', async () => {
        const model = manager({ status: 'missing', bytes: 0 })
        const { panel } = mount(model)
        await settle()

        panel.querySelector<HTMLButtonElement>('[data-voice-action="retry"]')!.click()
        await settle()
        expect(model.load).toHaveBeenCalledOnce()

        panel.querySelector<HTMLButtonElement>('[data-voice-action="remove"]')!.click()
        await settle()
        expect(model.remove).toHaveBeenCalledOnce()

        const host = document.createElement('div')
        host.dataset.voiceInput = '{}'
        const input = document.createElement('input')
        host.append(input)
        document.body.append(host)
        await settle()
        const checks = model.check.mock.calls.length
        input.dispatchEvent(new CustomEvent('voice-input:model-ready'))
        await settle()
        expect(model.check.mock.calls.length).toBeGreaterThan(checks)
    })

    it('reflects permission status, stops the test stream, and disposes listeners on abort', async () => {
        const stopped = vi.fn()
        const stream = { getTracks: () => [{ stop: stopped }] }
        Object.defineProperty(navigator, 'mediaDevices', {
            configurable: true,
            value: { getUserMedia: vi.fn(async () => stream) },
        })
        Object.defineProperty(navigator, 'permissions', {
            configurable: true,
            value: { query: vi.fn(async () => ({ state: 'granted', onchange: null })) },
        })
        Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true })
        const model = manager({ status: 'ready', bytes: 42 })
        const controller = new AbortController()
        const { panel } = mount(model, controller)
        await settle()
        expect(panel.querySelector('[data-voice-diagnostic="microphone"] dd')?.textContent).toBe(
            'diag_microphone_granted',
        )

        panel.querySelector<HTMLButtonElement>('[data-voice-action="microphone"]')!.click()
        await settle()
        expect(stopped).toHaveBeenCalledOnce()
        expect(panel.querySelector('[data-voice-diagnostic="microphone"] dd')?.textContent).toBe(
            'diag_microphone_granted',
        )

        const before = model.check.mock.calls.length
        controller.abort()
        document.dispatchEvent(new CustomEvent('voice-input:model-ready'))
        await settle()
        expect(model.check.mock.calls.length).toBe(before)
    })

    it('updates network state for online and offline events and reacts to permission changes', async () => {
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
        const permission = {
            state: 'granted' as PermissionState,
            onchange: null as (() => void) | null,
        }
        Object.defineProperty(navigator, 'mediaDevices', {
            configurable: true,
            value: { getUserMedia: vi.fn() },
        })
        Object.defineProperty(navigator, 'permissions', {
            configurable: true,
            value: { query: vi.fn(async () => permission) },
        })
        const model = manager({ status: 'missing', bytes: 0 })
        const { panel } = mount(model)
        await settle()

        permission.state = 'denied'
        permission.onchange?.()
        expect(panel.querySelector('[data-voice-diagnostic="microphone"] dd')?.textContent).toBe(
            'diag_microphone_denied',
        )

        Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
        window.dispatchEvent(new Event('offline'))
        expect(panel.querySelector('[data-voice-diagnostic="network"] dd')?.textContent).toBe(
            'diag_network_offline',
        )
        expect(panel.querySelector('[data-voice-diagnostic="network"]')?.hasAttribute('data-offline')).toBe(
            true,
        )

        Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
        window.dispatchEvent(new Event('online'))
        expect(panel.querySelector('[data-voice-diagnostic="network"] dd')?.textContent).toBe(
            'diag_network_online',
        )
        expect(panel.querySelector('[data-voice-diagnostic="network"]')?.hasAttribute('data-offline')).toBe(
            false,
        )
    })

    it('runs direct download, verify, start, and clear actions', async () => {
        const model = manager({ status: 'ready', bytes: 42 })
        const start = vi.fn()
        const panel = document.createElement('div')
        panel.dataset.voiceDiagnostics = ''
        document.body.append(panel)
        diagnostics(
            panel,
            config(),
            model,
            new AbortController().signal,
            start,
            vi.fn(async () => {}),
        )
        await settle()

        panel.querySelector<HTMLButtonElement>('[data-voice-action="download"]')!.click()
        await settle()
        expect(model.load).toHaveBeenCalledOnce()
        expect(model.load.mock.calls[0]?.[1]?.cache).toBe(true)

        panel.querySelector<HTMLButtonElement>('[data-voice-action="verify"]')!.click()
        await settle()
        expect(model.check.mock.calls.length).toBeGreaterThan(1)
        expect(panel.querySelector('[role="status"]')?.textContent).toBe('diag_model_verified')

        panel.querySelector<HTMLButtonElement>('[data-voice-action="start"]')!.click()
        expect(start).toHaveBeenCalledOnce()

        panel.querySelector<HTMLButtonElement>('[data-voice-action="clear"]')!.click()
        await settle()
        expect(model.clear).toHaveBeenCalledOnce()
    })

    it('shows a safe localized deployment error when a model asset is missing', async () => {
        const model = manager({ status: 'missing', bytes: 0 })
        model.load.mockRejectedValueOnce(
            Object.assign(new Error('private server response'), { code: 'missingAsset' }),
        )
        const { panel } = mount(model)
        await settle()

        panel.querySelector<HTMLButtonElement>('[data-voice-action="download"]')!.click()
        await settle()

        expect(panel.querySelector('[role="status"]')?.textContent).toBe('missingAsset')
        expect(panel.querySelector('[role="status"]')?.textContent).not.toContain('private server response')
    })

    it('selects English without installing it and scopes checks and clear to that model', async () => {
        const model = manager({ status: 'missing', bytes: 0 })
        const { panel, start } = mount(model)
        await settle()

        const selector = panel.querySelector<HTMLSelectElement>('[data-voice-action="language"]')
        expect(selector).not.toBeNull()
        expect(selector?.value).toBe('ar')
        expect(model.load).not.toHaveBeenCalled()

        selector!.value = 'en'
        selector!.dispatchEvent(new Event('change', { bubbles: true }))
        await settle()

        expect(model.check).toHaveBeenCalledWith('en')
        expect(model.load).not.toHaveBeenCalled()

        panel.querySelector<HTMLButtonElement>('[data-voice-action="start"]')!.click()
        expect(start).toHaveBeenCalledWith('en')

        panel.querySelector<HTMLButtonElement>('[data-voice-action="clear"]')!.click()
        await settle()
        expect(model.clear).toHaveBeenCalledWith('en')
    })

    it('ignores a stale cache check when switching languages while checks overlap', async () => {
        const model = manager({ status: 'missing', bytes: 0 })
        const checks: Array<{
            language: string
            resolve: (value: { status: 'ready' | 'missing'; bytes: number; version: string }) => void
        }> = []
        model.check.mockImplementation(
            (language = 'ar') =>
                new Promise((resolve) => {
                    checks.push({ language, resolve })
                }),
        )
        const { panel } = mount(model)
        const selector = panel.querySelector<HTMLSelectElement>('[data-voice-action="language"]')!
        selector.value = 'en'
        selector.dispatchEvent(new Event('change', { bubbles: true }))
        expect(checks.map((check) => check.language)).toEqual(['ar', 'en'])

        checks[0].resolve({ status: 'ready', bytes: 99, version: 'old-ar' })
        checks[1].resolve({ status: 'missing', bytes: 0, version: 'new-en' })
        await settle()

        expect(panel.querySelector('[data-voice-diagnostic="model"] dd')?.textContent).toBe(
            'diag_model_missing',
        )
        expect(panel.querySelector('[data-voice-diagnostic="model-version"] dd')?.textContent).toBe('new-en')
    })
})
