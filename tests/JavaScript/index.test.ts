// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const controls = vi.hoisted(() => ({
    dictations: [] as Array<{
        preload: ReturnType<typeof vi.fn>
        open: ReturnType<typeof vi.fn>
        reset: ReturnType<typeof vi.fn>
        close: ReturnType<typeof vi.fn>
        interrupt: ReturnType<typeof vi.fn>
    }>,
    modelManagers: [] as unknown[],
    modelReject: false,
    closeReject: false,
}))

vi.mock('../../resources/js/Dictation', () => ({
    Dictation: class {
        readonly open = vi.fn()
        readonly preload = vi.fn(async () => {})
        readonly reset = vi.fn(async () => {})
        readonly close = vi.fn(async () => {
            if (controls.closeReject) throw new Error('close failed')
        })
        readonly interrupt = vi.fn()

        constructor() {
            controls.dictations.push(this)
        }
    },
}))

vi.mock('../../resources/js/models/ModelManager', () => ({
    ModelManager: class {
        readonly load = vi.fn(async () => {
            if (controls.modelReject) throw new Error('preload failed')
            return {}
        })
        readonly check = vi.fn(async () => ({ status: 'missing', bytes: 0 }))
        readonly resolve = vi.fn(() => ({
            id: 'ar',
            language: 'ar',
            model: {
                version: 'test',
                languages: ['ar'],
                model: { file: 'ar.tzf.gz', bytes: 1, sha256: '0'.repeat(64) },
                vad: { file: 'silero_vad.onnx.gz', bytes: 1, sha256: '0'.repeat(64) },
            },
        }))
        readonly remove = vi.fn(async () => {})
        readonly clear = vi.fn(async () => {})

        constructor() {
            controls.modelManagers.push(this)
        }
    },
}))

const messages = {
    start: 'Start voice input',
    invalidField: 'Invalid field',
    processingFailed: 'Processing failed',
    conflict: 'Conflict',
    diag_no_matching_field: 'No visible voice field supports the selected language.',
}

function config(defaults: Record<string, unknown> = {}) {
    return {
        baseUrl: '/',
        locale: 'en',
        messages,
        defaults: {
            language: 'ar',
            languages: ['ar'],
            engine: 'tinyasr',
            offline: false,
            preload: false,
            ...defaults,
        },
        manifest: {
            revision: 'test',
            models: {
                ar: {
                    version: 'test',
                    languages: ['ar'],
                    model: { file: 'ar.tzf.gz', bytes: 1, sha256: '0'.repeat(64) },
                    vad: { file: 'silero_vad.onnx.gz', bytes: 1, sha256: '0'.repeat(64) },
                },
                en: {
                    version: 'test-en',
                    languages: ['en'],
                    model: { file: 'en.tzf.gz', bytes: 1, sha256: '0'.repeat(64) },
                    vad: { file: 'silero_vad.onnx.gz', bytes: 1, sha256: '0'.repeat(64) },
                },
            },
            assets: {},
        },
    }
}

async function boot(defaults: Record<string, unknown> = {}): Promise<void> {
    const script = document.createElement('script')
    script.type = 'application/json'
    script.dataset.voiceConfig = ''
    script.textContent = JSON.stringify(config(defaults))
    document.body.append(script)
    vi.resetModules()
    await import('../../resources/js/index')
    await Promise.resolve()
}

async function flushMutations(): Promise<void> {
    await Promise.resolve()
    await Promise.resolve()
    await new Promise((resolve) => setTimeout(resolve, 0))
}

beforeEach(() => {
    controls.dictations.length = 0
    controls.modelManagers.length = 0
    controls.modelReject = false
    controls.closeReject = false
    Object.defineProperty(HTMLElement.prototype, 'getClientRects', {
        configurable: true,
        value: () => [{ width: 100, height: 20 }],
    })
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
        configurable: true,
        value: vi.fn(),
    })
})

afterEach(() => {
    document.dispatchEvent(new Event('livewire:navigating'))
    document.body.replaceChildren()
    delete window.FilamentVoiceInput
    vi.restoreAllMocks()
})

describe('voice input registration observer', () => {
    it('does not rescan the document for unrelated application mutations', async () => {
        await boot()
        const querySelectorAll = vi.spyOn(document, 'querySelectorAll')
        const before = querySelectorAll.mock.calls.filter(
            ([selector]) => selector === '[data-voice-input]',
        ).length

        for (let index = 0; index < 100; index++) document.body.append(document.createElement('div'))
        await flushMutations()

        const after = querySelectorAll.mock.calls.filter(
            ([selector]) => selector === '[data-voice-input]',
        ).length
        expect(after).toBe(before)
    })

    it('mounts dynamic hosts and controls changed inside existing hosts', async () => {
        await boot()
        const host = document.createElement('div')
        host.dataset.voiceInput = JSON.stringify({ language: 'ar' })
        const input = document.createElement('input')
        input.name = 'dynamic'
        host.append(input)
        document.body.append(host)
        await flushMutations()
        expect(host.querySelector('[data-voice-trigger]')).not.toBeNull()

        host.replaceChildren(Object.assign(document.createElement('textarea'), { name: 'replacement' }))
        await flushMutations()
        expect(host.querySelector('[data-voice-trigger]')).not.toBeNull()
        expect(host.querySelector('input')).toBeNull()
    })

    it('handles microphone controls, shortcuts, blocked fields and preload failures', async () => {
        controls.modelReject = true
        await boot()
        const wrapper = document.createElement('section')
        const host = document.createElement('div')
        host.dataset.voiceInput = JSON.stringify({ language: 'ar', shortcut: 'Ctrl+Space' })
        const input = document.createElement('input')
        input.name = 'voice-notes'
        host.append(input)
        wrapper.append(host)
        document.body.append(wrapper)
        await flushMutations()

        const button = host.querySelector<HTMLButtonElement>('[data-voice-trigger]')!
        const down = new MouseEvent('mousedown', { cancelable: true })
        expect(button.dispatchEvent(down)).toBe(false)
        button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
        expect(controls.dictations[0].open).toHaveBeenCalledOnce()

        input.dispatchEvent(
            new KeyboardEvent('keydown', { key: ' ', ctrlKey: true, bubbles: true, cancelable: true }),
        )
        expect(controls.dictations[0].open).toHaveBeenCalledTimes(2)

        input.disabled = true
        button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
        expect(controls.dictations[0].open).toHaveBeenCalledTimes(2)
        input.disabled = false
        input.dataset.voiceSensitive = ''
        button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
        expect(controls.dictations[0].open).toHaveBeenCalledTimes(2)

        const preloadHost = document.createElement('div')
        preloadHost.dataset.voiceInput = JSON.stringify({ language: 'ar', offline: true, preload: true })
        preloadHost.append(document.createElement('textarea'))
        wrapper.append(preloadHost)
        await flushMutations()
        await settlePreload()
        expect((controls.modelManagers[0] as { load: ReturnType<typeof vi.fn> }).load).toHaveBeenCalled()
    })

    it.each([{ privacyMode: true }, { idleTimeout: 0 }, { engine: 'custom' }])(
        'limits preload to asset preparation for %o',
        async (override) => {
            await boot()
            const host = document.createElement('textarea')
            host.dataset.voiceInput = JSON.stringify({
                language: 'ar',
                offline: true,
                preload: true,
                privacyMode: false,
                idleTimeout: 60,
                ...override,
            })
            document.body.append(host)
            await flushMutations()
            expect(controls.dictations[0].preload).not.toHaveBeenCalled()
            expect(
                (controls.modelManagers[0] as { load: ReturnType<typeof vi.fn> }).load,
            ).toHaveBeenCalledOnce()
        },
    )

    it('warms the shared engine without opening recognition until the user clicks', async () => {
        await boot()
        const host = document.createElement('div')
        host.dataset.voiceInput = JSON.stringify({
            language: 'ar',
            offline: true,
            preload: true,
            privacyMode: false,
            idleTimeout: 60,
        })
        host.append(document.createElement('input'))
        document.body.append(host)
        await flushMutations()

        const dictation = controls.dictations[0] as {
            preload: ReturnType<typeof vi.fn>
            open: ReturnType<typeof vi.fn>
        }
        expect(dictation.preload).toHaveBeenCalledOnce()
        expect(dictation.open).not.toHaveBeenCalled()
        expect((controls.modelManagers[0] as { load: ReturnType<typeof vi.fn> }).load).not.toHaveBeenCalled()

        host.querySelector<HTMLButtonElement>('[data-voice-trigger]')?.click()
        expect(dictation.open).toHaveBeenCalledOnce()
    })

    it('resets a warming shared engine during navigation without opening a session', async () => {
        await boot()
        const warming = Promise.withResolvers<void>()
        const host = document.createElement('div')
        host.dataset.voiceInput = JSON.stringify({
            language: 'ar',
            offline: true,
            preload: true,
            privacyMode: false,
            idleTimeout: 60,
        })
        host.append(document.createElement('textarea'))
        document.body.append(host)
        const dictation = controls.dictations[0] as {
            preload: ReturnType<typeof vi.fn>
            open: ReturnType<typeof vi.fn>
            close: ReturnType<typeof vi.fn>
            reset: ReturnType<typeof vi.fn>
        }
        dictation.preload.mockReturnValue(warming.promise)
        await flushMutations()
        expect(dictation.preload).toHaveBeenCalledOnce()
        expect(dictation.open).not.toHaveBeenCalled()

        document.dispatchEvent(new Event('livewire:navigating'))
        await flushMutations()
        expect(dictation.close).toHaveBeenCalledOnce()
        expect(dictation.reset).toHaveBeenCalledOnce()
        warming.resolve()
        await warming.promise
    })

    it('mounts and removes diagnostic panels when their marker changes', async () => {
        await boot()
        const panel = document.createElement('div')
        panel.dataset.voiceDiagnostics = ''
        document.body.append(panel)
        expect(
            document.querySelectorAll('[data-voice-diagnostics]:not([data-voice-diagnostics="panel"])'),
        ).toHaveLength(1)
        await flushMutations()
        expect(panel.querySelector('.fi-voice-diagnostics')).not.toBeNull()

        panel.removeAttribute('data-voice-diagnostics')
        await flushMutations()
        expect(panel.querySelector('.fi-voice-diagnostics')).toBeNull()
    })

    it('runs diagnostic start, visibility and page lifecycle callbacks', async () => {
        await boot()
        const wrapper = document.createElement('section')
        const host = document.createElement('div')
        host.dataset.voiceInput = JSON.stringify({ language: 'ar' })
        host.append(document.createElement('input'))
        const panel = document.createElement('div')
        panel.dataset.voiceDiagnostics = ''
        wrapper.append(host, panel)
        document.body.append(wrapper)
        await flushMutations()

        panel.querySelector<HTMLButtonElement>('[data-voice-action="start"]')?.click()
        expect(controls.dictations[0].open).toHaveBeenCalledOnce()

        panel.querySelector<HTMLButtonElement>('[data-voice-action="remove"]')?.click()
        await flushMutations()
        expect(controls.dictations[0].reset).toHaveBeenCalledOnce()

        Object.defineProperty(document, 'hidden', { configurable: true, value: true })
        document.dispatchEvent(new Event('visibilitychange'))
        expect(controls.dictations[0].interrupt).toHaveBeenCalledOnce()
        Object.defineProperty(document, 'hidden', { configurable: true, value: false })

        window.dispatchEvent(new Event('pagehide'))
        await flushMutations()
        expect(controls.dictations[0].close).toHaveBeenCalledOnce()
        expect(controls.dictations[0].reset).toHaveBeenCalledTimes(2)

        controls.closeReject = true
        window.dispatchEvent(new Event('pagehide'))
        await flushMutations()
        expect(controls.dictations[0].close).toHaveBeenCalledTimes(2)

        document.dispatchEvent(new Event('livewire:navigating'))
        expect(panel.querySelector('.fi-voice-diagnostics')).not.toBeNull()
    })

    it('starts a visible field matching the selected language and preselects a picker', async () => {
        await boot()
        const host = document.createElement('div')
        host.dataset.voiceInput = JSON.stringify({
            language: 'ar',
            languages: ['ar', 'en'],
            tooltip: 'Keep me',
        })
        host.append(document.createElement('input'))
        const panel = document.createElement('div')
        panel.dataset.voiceDiagnostics = ''
        document.body.append(host, panel)
        await flushMutations()

        panel.querySelector<HTMLSelectElement>('[data-voice-action="language"]')!.value = 'en'
        panel
            .querySelector<HTMLSelectElement>('[data-voice-action="language"]')!
            .dispatchEvent(new Event('change', { bubbles: true }))
        panel.querySelector<HTMLButtonElement>('[data-voice-action="start"]')!.click()

        expect(controls.dictations[0].open).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ language: 'en', tooltip: 'Keep me', languages: ['ar', 'en'] }),
            host.querySelector('[data-voice-trigger]'),
            true,
        )
        host.querySelector<HTMLButtonElement>('[data-voice-trigger]')!.click()
        expect(controls.dictations[0].open).toHaveBeenLastCalledWith(
            expect.anything(),
            expect.objectContaining({ language: 'ar' }),
            host.querySelector('[data-voice-trigger]'),
            false,
        )
    })

    it('does not activate an ineligible field and shows the localized no-match message', async () => {
        await boot()
        const host = document.createElement('div')
        host.dataset.voiceInput = JSON.stringify({ language: 'ar' })
        host.append(document.createElement('input'))
        const panel = document.createElement('div')
        panel.dataset.voiceDiagnostics = ''
        document.body.append(host, panel)
        await flushMutations()

        panel.querySelector<HTMLSelectElement>('[data-voice-action="language"]')!.value = 'en'
        panel
            .querySelector<HTMLSelectElement>('[data-voice-action="language"]')!
            .dispatchEvent(new Event('change', { bubbles: true }))
        panel.querySelector<HTMLButtonElement>('[data-voice-action="start"]')!.click()

        expect(controls.dictations[0].open).not.toHaveBeenCalled()
        expect(document.querySelector('.fvi-toast')?.textContent).toContain(messages.diag_no_matching_field)
    })

    it('constructs the configured TinyASR engine through the public extension registry', async () => {
        await boot()
        const { extensions } = await import('../../resources/js/extensions')
        const { TinyAsrEngine } = await import('../../resources/js/engines/TinyAsrEngine')
        const create = extensions.engines.get('tinyasr')
        expect(create).toBeDefined()
        const engine = create!({} as never)
        expect(engine).toBeInstanceOf(TinyAsrEngine)
        await engine.dispose()
    })
})

async function settlePreload(): Promise<void> {
    await Promise.resolve()
    await Promise.resolve()
}
