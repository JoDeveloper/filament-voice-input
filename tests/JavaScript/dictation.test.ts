// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const controls = vi.hoisted(() => ({
    browserIssue: null as string | null,
    numericReview: false,
    englishNumericReview: false,
    numericReviewLanguages: [] as string[],
    notify: vi.fn(),
    engines: [] as MockEngine[],
    dialogs: [] as MockDialog[],
    sessions: [] as MockSession[],
}))

type MockEngine = SpeechEngine

type SessionHooks = {
    state: (state: string) => void
    progress: (loaded: number, total: number) => void
    partial: (text: string) => void
    level: (rms: number) => void
    time: (seconds: number) => void
    error: (error: unknown) => void
    final: (text: string, originalText?: string) => void
}

type DialogActions = {
    cancel: () => void
    pause: () => void
    resume: () => void
    stop: () => void
    again: (language: string) => void
    insert: (text: string, mode: string) => void
}

type MockDialog = {
    actions: DialogActions
    preparing: ReturnType<typeof vi.fn>
    ready: ReturnType<typeof vi.fn>
    recording: ReturnType<typeof vi.fn>
    processing: ReturnType<typeof vi.fn>
    progressValue: ReturnType<typeof vi.fn>
    level: ReturnType<typeof vi.fn>
    time: ReturnType<typeof vi.fn>
    preview: ReturnType<typeof vi.fn>
    review: ReturnType<typeof vi.fn>
    error: ReturnType<typeof vi.fn>
    warn: ReturnType<typeof vi.fn>
    close: () => void
    choose: ReturnType<typeof vi.fn>
}

type MockSession = {
    engine: unknown
    hooks: SessionHooks
    reachedLimit: boolean
    start: ReturnType<typeof vi.fn>
    stop: ReturnType<typeof vi.fn>
    pause: ReturnType<typeof vi.fn>
    resume: ReturnType<typeof vi.fn>
    cancel: ReturnType<typeof vi.fn>
}

vi.mock('../../resources/js/audio/AudioCapture', () => ({
    AudioCapture: class {},
}))

vi.mock('../../resources/js/RecognitionSession', () => ({
    RecognitionSession: class {
        readonly engine: unknown
        readonly hooks: SessionHooks
        readonly reachedLimit = false
        readonly start = vi.fn(async () => {})
        readonly stop = vi.fn(async () => {})
        readonly pause = vi.fn()
        readonly resume = vi.fn()
        readonly cancel = vi.fn(async () => {})

        constructor(engine: unknown, _capture: unknown, _options: unknown, hooks: SessionHooks) {
            this.engine = engine
            this.hooks = hooks
            controls.sessions.push(this as unknown as MockSession)
        }
    },
}))

vi.mock('../../resources/js/ui/VoiceDialog', () => ({
    VoiceDialog: class {
        readonly actions: DialogActions
        readonly preparing = vi.fn()
        readonly ready = vi.fn()
        readonly recording = vi.fn()
        readonly processing = vi.fn()
        readonly progressValue = vi.fn()
        readonly level = vi.fn()
        readonly time = vi.fn()
        readonly preview = vi.fn()
        readonly review = vi.fn()
        readonly error = vi.fn()
        readonly warn = vi.fn()
        readonly close = vi.fn()
        readonly choose = vi.fn()

        constructor(_config: unknown, _options: unknown, actions: DialogActions) {
            this.actions = actions
            controls.dialogs.push(this as unknown as MockDialog)
        }
    },
}))

vi.mock('../../resources/js/BrowserCompatibility', () => ({
    BrowserCompatibility: { issue: () => controls.browserIssue },
}))

vi.mock('../../resources/js/arabic/ArabicTextProcessor', () => ({
    ArabicTextProcessor: { process: (text: string) => text.trim() },
}))

vi.mock('../../resources/js/arabic/NumericReview', () => ({
    NumericReview: {
        requiresReview: () => {
            controls.numericReviewLanguages.push('ar')
            return controls.numericReview
        },
    },
}))

vi.mock('../../resources/js/english/EnglishNumericReview', () => ({
    EnglishNumericReview: {
        requiresReview: () => {
            controls.numericReviewLanguages.push('en')
            return controls.englishNumericReview
        },
    },
}))

vi.mock('../../resources/js/ui/elements', async () => {
    const actual = await vi.importActual<typeof import('../../resources/js/ui/elements')>(
        '../../resources/js/ui/elements',
    )
    return { ...actual, notify: controls.notify }
})

import { Dictation } from '../../resources/js/Dictation'
import { LiveFields, liveForms } from '../../resources/js/voice-to-form/live-fields'
import { extensions } from '../../resources/js/extensions'
import { TinyAsrEngine } from '../../resources/js/engines/TinyAsrEngine'
import { BilingualEngine } from '../../resources/js/engines/BilingualEngine'
import type { FieldAdapter } from '../../resources/js/adapters/FieldAdapter'
import type { SpeechEngine, VoiceConfig, VoiceOptions } from '../../resources/js/types'

import { options } from './voiceOptions'

const testAsset = { file: 'test', bytes: 1, sha256: 'a'.repeat(64) }
const testAssets = {
    wasm: testAsset,
    worker: testAsset,
    worklet: testAsset,
    js: testAsset,
    css: testAsset,
}

function config(): VoiceConfig {
    return {
        baseUrl: '/',
        locale: 'ar',
        messages: {
            conflict: 'conflict',
            inserted: 'inserted',
            undo: 'undo',
            confirm: 'confirm',
            processingFailed: 'processingFailed',
            interrupted: 'interrupted',
            denied: 'denied',
        },
        defaults: options(),
        manifest: { revision: 'test', models: {}, assets: testAssets },
    }
}

function field(): FieldAdapter {
    const element = document.createElement('textarea')
    element.name = 'notes'
    document.body.append(element)
    return {
        element,
        value: '',
        hasSelection: false,
        valid: vi.fn(() => true),
        insert: vi.fn(() => vi.fn()),
    }
}

function engine(): MockEngine {
    const value: MockEngine = {
        workletUrl: 'blob:worklet',
        initialize: vi.fn(async () => {}),
        loadModel: vi.fn(async () => {}),
        start: vi.fn(async () => {}),
        acceptAudio: vi.fn(async () => {}),
        stop: vi.fn(async () => ({ text: '' })),
        cancel: vi.fn(async () => {}),
        dispose: vi.fn(async () => {}),
    }
    controls.engines.push(value)
    return value
}

function setup() {
    const testEngine = engine()
    extensions.engines.set('test-engine', () => testEngine)
    const dictation = new Dictation(config(), {} as never)
    const target = field()
    return { dictation, target, testEngine }
}

async function settle(): Promise<void> {
    await Promise.resolve()
    await Promise.resolve()
}

beforeEach(() => {
    controls.browserIssue = null
    controls.numericReview = false
    controls.englishNumericReview = false
    controls.numericReviewLanguages.length = 0
    controls.notify.mockReset()
    controls.engines.length = 0
    controls.dialogs.length = 0
    controls.sessions.length = 0
    document.body.replaceChildren()
    Object.defineProperty(HTMLElement.prototype, 'getClientRects', {
        configurable: true,
        value: () => [{ width: 100, height: 20 }],
    })
    Object.defineProperty(window, 'isSecureContext', {
        configurable: true,
        value: true,
    })
    Object.defineProperty(navigator, 'onLine', {
        configurable: true,
        value: true,
    })
})

afterEach(async () => {
    extensions.engines.delete('test-engine')
    for (const dialog of controls.dialogs) dialog.close()
    document.body.replaceChildren()
    vi.restoreAllMocks()
})

describe('Dictation lifecycle', () => {
    it('starts bilingual recognition automatically for a single field when Arabic and English are enabled', async () => {
        const dictation = new Dictation(config(), {} as never)
        const target = field()
        const bilingualOptions = options({ engine: 'tinyasr', languages: ['ar', 'en'] })

        dictation.open(target, bilingualOptions)
        await settle()

        expect(controls.dialogs[0].choose).not.toHaveBeenCalled()
        expect(controls.sessions[0].engine).toBeInstanceOf(BilingualEngine)
        expect((controls.sessions[0].engine as BilingualEngine).fields).toEqual([])
    })

    it('waits for confirmation and uses only the selected model in diagnostics', async () => {
        const dictation = new Dictation(config(), {} as never)
        const diagnostic = options({ engine: 'tinyasr', language: 'en', languages: ['ar', 'en'] })
        dictation.open(field(), diagnostic, undefined, true)
        await settle()

        expect(controls.dialogs[0].choose).toHaveBeenCalledOnce()
        expect(controls.sessions).toHaveLength(0)
        controls.dialogs[0].actions.again('en')
        await settle()

        expect(controls.sessions).toHaveLength(1)
        expect(controls.sessions[0].engine).not.toBeInstanceOf(BilingualEngine)
        expect(diagnostic.languages).toEqual(['en'])
    })

    it('keeps voice-to-form field labels while enabling bilingual recognition', async () => {
        const dictation = new Dictation(config(), {} as never)
        const target = field()
        const wrapper = document.createElement('fvi-voice-to-form')
        wrapper.dataset.fields = '[{"type":"text","name":"name","labels":{"ar":["الاسم"],"en":["name"]}}]'
        target.element.setAttribute('data-vtf-draft', '')
        wrapper.append(target.element)
        document.body.append(wrapper)

        dictation.open(target, options({ engine: 'tinyasr', languages: ['ar', 'en'] }))
        await settle()

        expect(controls.dialogs[0].choose).not.toHaveBeenCalled()
        expect((controls.sessions[0].engine as BilingualEngine).fields).toEqual([
            { type: 'text', name: 'name', labels: { ar: ['الاسم'], en: ['name'] } },
        ])
    })

    it('keeps the language chooser for custom engines with Arabic and English enabled', async () => {
        const { dictation } = setup()
        dictation.open(field(), options({ languages: ['ar', 'en'] }))
        await settle()

        expect(controls.dialogs[0].choose).toHaveBeenCalledOnce()
        expect(controls.sessions).toHaveLength(0)
    })

    it('opens a valid field, forwards session state, and reviews final text', async () => {
        const { dictation, target } = setup()
        const events: string[] = []
        target.element.addEventListener('voice-input:model-loading', () => events.push('loading'))
        target.element.addEventListener('voice-input:model-ready', () => events.push('ready'))
        target.element.addEventListener('voice-input:started', () => events.push('started'))
        target.element.addEventListener('voice-input:paused', () => events.push('paused'))
        target.element.addEventListener('voice-input:resumed', () => events.push('resumed'))
        target.element.addEventListener('voice-input:partial', () => events.push('partial'))
        dictation.open(target, options())
        await settle()

        const dialog = controls.dialogs[0]
        const session = controls.sessions[0]
        session.hooks.state('preparing')
        session.hooks.progress(4, 10)
        session.hooks.state('ready')
        session.hooks.state('listening')
        session.hooks.state('paused')
        session.hooks.state('listening')
        session.hooks.partial('نص تجريبي')
        session.hooks.level(0.2)
        session.hooks.time(3)
        session.hooks.final('  نص تجريبي  ')

        expect(events).toEqual(['loading', 'ready', 'started', 'paused', 'resumed', 'partial'])
        expect(dialog.progressValue).toHaveBeenCalledWith(4, 10)
        expect(dialog.ready).toHaveBeenCalledOnce()
        expect(dialog.preview).toHaveBeenCalledWith('نص تجريبي')
        expect(dialog.review).toHaveBeenCalledWith(
            'نص تجريبي',
            '  نص تجريبي  ',
            false,
            false,
            false,
            undefined,
        )
    })

    it('uses the dialog stop, pause, resume and retry actions', async () => {
        const { dictation } = setup()
        dictation.open(field(), options())
        await settle()
        const dialog = controls.dialogs[0]
        const session = controls.sessions[0]

        dialog.actions.pause()
        dialog.actions.resume()
        dialog.actions.stop()
        session.hooks.error(new Error('failed'))
        await settle()
        dialog.actions.again('en')
        await settle()

        expect(session.pause).toHaveBeenCalledOnce()
        expect(session.resume).toHaveBeenCalledOnce()
        expect(session.stop).toHaveBeenCalledOnce()
        expect(controls.sessions).toHaveLength(2)
        expect((dictation as unknown as { options: VoiceOptions }).options?.language).toBe('en')
    })

    it('routes dialog cancellation through close', async () => {
        const { dictation } = setup()
        dictation.open(field(), options())
        await settle()

        const dialog = controls.dialogs[0]
        dialog.actions.cancel()
        await settle()

        expect(dialog.close).toHaveBeenCalledOnce()
    })

    it('uses the chosen language for English dictionary and spoken number review', async () => {
        const { dictation, target } = setup()
        controls.englishNumericReview = true
        dictation.open(
            target,
            options({
                languages: ['ar', 'en'],
                reviewBeforeInsert: false,
                dictionary: { parcels: 'packages' },
            }),
        )
        const dialog = controls.dialogs[0]
        dialog.actions.again('en')
        await settle()
        controls.sessions[0].hooks.final('send twenty parcels')
        expect(dialog.review).toHaveBeenCalledWith(
            'send twenty packages',
            'send twenty parcels',
            false,
            false,
            true,
            undefined,
        )
        expect(target.insert).not.toHaveBeenCalled()
    })

    it('checks both numeric analyzers for automatic mixed-language single-field recognition', async () => {
        const dictation = new Dictation(config(), {} as never)
        vi.spyOn(BilingualEngine.prototype, 'recordingLanguages', 'get').mockReturnValue(['ar', 'en'])
        controls.englishNumericReview = true
        dictation.open(field(), options({ engine: 'tinyasr', languages: ['ar', 'en'], language: 'ar' }))
        await settle()
        controls.sessions[0].hooks.final('invoice ID')

        expect(controls.numericReviewLanguages).toEqual(['ar', 'en'])
        expect(controls.dialogs[0].review.mock.calls[0]?.[4]).toBe(true)
    })

    it('checks the Arabic analyzer for numberless cues when English is preferred', async () => {
        const dictation = new Dictation(config(), {} as never)
        vi.spyOn(BilingualEngine.prototype, 'recordingLanguages', 'get').mockReturnValue(['ar', 'en'])
        controls.numericReview = true
        dictation.open(field(), options({ engine: 'tinyasr', languages: ['ar', 'en'], language: 'en' }))
        await settle()
        controls.sessions[0].hooks.final('رقم المعاملة')

        expect(controls.numericReviewLanguages).toContain('ar')
        expect(controls.dialogs[0].review.mock.calls[0]?.[4]).toBe(true)
    })

    it.each(['conflicting readings', 'a previous draft', 'offline mode', 'the recording limit'])(
        'keeps Voice to Form in review for %s',
        async (reason) => {
            const { dictation, target } = setup()
            const recording = new LiveFields(target.element, [])
            liveForms.set(target.element, recording)
            controls.numericReview = true
            if (reason === 'a previous draft') Object.defineProperty(target, 'value', { value: 'price 2' })
            if (reason === 'offline mode') Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })

            dictation.open(target, options({ reviewBeforeInsert: false }))
            await settle()
            const session = controls.sessions[0]
            session.reachedLimit = reason === 'the recording limit'
            session.hooks.final('price 25', reason === 'conflicting readings' ? 'price 250' : undefined)

            expect(controls.dialogs[0].review).toHaveBeenCalledOnce()
            expect(target.insert).not.toHaveBeenCalled()
            expect(recording.finalText).toBeUndefined()
            recording.dispose()
            await dictation.close()
        },
    )

    it('requires review for numeric speech in single-field dictation', async () => {
        const { dictation, target } = setup()
        controls.numericReview = true
        dictation.open(target, options({ reviewBeforeInsert: false }))
        await settle()
        const dialog = controls.dialogs[0]
        const session = controls.sessions[0]
        session.hooks.final('المبلغ 20 ريال')

        expect(dialog.review).toHaveBeenCalledWith(
            'المبلغ 20 ريال',
            'المبلغ 20 ريال',
            false,
            false,
            true,
            undefined,
        )
        expect(target.insert).not.toHaveBeenCalled()
    })

    it('inserts from review, emits completion, and disposes the engine', async () => {
        const { dictation, target, testEngine } = setup()
        const inserted = vi.fn()
        target.element.addEventListener('voice-input:completed', inserted)
        target.element.addEventListener('voice-input:inserted', inserted)
        dictation.open(target, options())
        await settle()
        const dialog = controls.dialogs[0]
        controls.sessions[0].hooks.final('نص')
        dialog.actions.insert('نص معدل', 'append')
        await settle()

        expect(target.insert).toHaveBeenCalledWith('نص معدل', 'append')
        expect(inserted).toHaveBeenCalledTimes(2)
        expect(dialog.close).toHaveBeenCalledOnce()
        expect(testEngine.dispose).toHaveBeenCalledOnce()
    })

    it('executes a guarded undo callback for the original field', async () => {
        const { dictation, target } = setup()
        const undo = vi.fn()
        target.insert = vi.fn(() => undo)
        dictation.open(target, options())
        await settle()
        controls.sessions[0].hooks.final('نص')
        controls.dialogs[0].actions.insert('نص معدل', 'append')
        await settle()

        const guardedUndo = controls.notify.mock.calls.at(-1)?.[1] as (() => void) | undefined
        guardedUndo?.()
        expect(undo).toHaveBeenCalledOnce()
    })

    it('fails closed on permission errors and reports the field error', async () => {
        const { dictation, target, testEngine } = setup()
        const error = vi.fn()
        target.element.addEventListener('voice-input:error', error)
        dictation.open(target, options())
        await settle()
        controls.sessions[0].hooks.error(
            Object.assign(new Error('permission denied'), {
                name: 'permissionDenied',
            }),
        )
        await settle()

        expect(controls.dialogs[0].error).toHaveBeenCalledWith('denied')
        expect(error).toHaveBeenCalledOnce()
        expect(testEngine.dispose).toHaveBeenCalledOnce()
    })

    it('ignores stale callbacks after closing and reopening a field', async () => {
        const { dictation, target } = setup()
        dictation.open(target, options())
        await settle()
        const oldSession = controls.sessions[0]
        const oldDialog = controls.dialogs[0]
        await dictation.close()

        dictation.open(target, options())
        await settle()
        const currentDialog = controls.dialogs[1]
        oldSession.hooks.final('stale')
        oldSession.hooks.error(new Error('stale'))

        expect(oldDialog.review).not.toHaveBeenCalled()
        expect(currentDialog.review).not.toHaveBeenCalled()
    })

    it('interrupts and disposes active recognition, and reset rejects while open', async () => {
        const { dictation, testEngine } = setup()
        dictation.open(field(), options())
        await settle()
        await expect(dictation.reset()).rejects.toThrow('conflict')
        dictation.interrupt()
        await settle()

        expect(controls.sessions[0].cancel).toHaveBeenCalledOnce()
        expect(controls.dialogs[0].error).toHaveBeenCalledWith('interrupted')
        expect(testEngine.dispose).toHaveBeenCalledOnce()
        await dictation.close()
        await expect(dictation.reset()).resolves.toBeUndefined()
    })

    it('rejects a second open and refuses an invalid field without starting a session', async () => {
        const first = setup()
        first.dictation.open(first.target, options())
        await settle()
        const second = field()
        first.dictation.open(second, options())
        expect(controls.notify).toHaveBeenCalledWith('conflict')

        const invalid = field()
        invalid.valid = vi.fn(() => false)
        const secondDictation = new Dictation(config(), {} as never)
        extensions.engines.set('test-engine', () => engine())
        secondDictation.open(invalid, options())
        await settle()
        expect(controls.sessions).toHaveLength(1)
    })

    it('reports browser compatibility failures before opening a dialog', () => {
        controls.browserIssue = 'unsupported'
        const { dictation, target } = setup()
        const error = vi.fn()
        target.element.addEventListener('voice-input:error', error)
        dictation.open(target, options())

        expect(error).toHaveBeenCalledOnce()
        expect(controls.notify).toHaveBeenCalledWith(undefined)
        expect(controls.dialogs).toHaveLength(0)
        expect(controls.sessions).toHaveLength(0)
    })

    it('warns for an invalid field and releases an idle engine after cancel', async () => {
        vi.useFakeTimers()
        try {
            const { dictation, target, testEngine } = setup()
            dictation.open(target, options({ languages: ['ar', 'en'], idleTimeout: 1, privacyMode: false }))
            await Promise.resolve()
            target.valid = vi.fn(() => false)
            vi.advanceTimersByTime(250)
            expect(controls.dialogs[0].warn).toHaveBeenCalledWith('invalidField')

            ;(dictation as unknown as { engine: MockEngine }).engine = testEngine
            controls.dialogs[0].actions.cancel()
            vi.advanceTimersByTime(1000)
            await Promise.resolve()
            expect(testEngine.dispose).toHaveBeenCalledOnce()
        } finally {
            vi.useRealTimers()
        }
    })

    it('preloads the shared TinyASR engine without opening a session or microphone', async () => {
        const initialize = vi.spyOn(TinyAsrEngine.prototype, 'initialize').mockResolvedValue()
        const loadModel = vi.spyOn(TinyAsrEngine.prototype, 'loadModel').mockResolvedValue()
        const dispose = vi.spyOn(TinyAsrEngine.prototype, 'dispose').mockResolvedValue()
        const dictation = new Dictation(config(), {} as never)
        const preloadOptions = options({ engine: 'tinyasr', privacyMode: false, idleTimeout: 60 })

        await dictation.preload(preloadOptions, new AbortController().signal)
        expect(initialize).toHaveBeenCalledOnce()
        expect(loadModel).toHaveBeenCalledWith('ar')
        expect(controls.sessions).toHaveLength(0)
        expect(controls.dialogs).toHaveLength(0)
        expect(dispose).not.toHaveBeenCalled()

        const target = field()
        dictation.open(target, preloadOptions)
        await settle()
        expect(controls.sessions).toHaveLength(1)
        await dictation.close()
        expect(dispose).toHaveBeenCalledOnce()
    })

    it('preloads both models for bilingual single-field dictation and reuses that engine', async () => {
        const initialize = vi.spyOn(BilingualEngine.prototype, 'initialize').mockResolvedValue()
        const loadModel = vi.spyOn(BilingualEngine.prototype, 'loadModel').mockResolvedValue()
        const dispose = vi.spyOn(BilingualEngine.prototype, 'dispose').mockResolvedValue()
        const dictation = new Dictation(config(), {} as never)
        const preloadOptions = options({ engine: 'tinyasr', languages: ['ar', 'en'], privacyMode: false })

        await dictation.preload(preloadOptions, new AbortController().signal)
        expect(initialize).toHaveBeenCalledOnce()
        expect(loadModel).toHaveBeenCalledWith('ar')
        const warmed = (dictation as unknown as { engine: BilingualEngine }).engine
        expect(warmed).toBeInstanceOf(BilingualEngine)

        dictation.open(field(), preloadOptions)
        await settle()
        expect(controls.dialogs[0].choose).not.toHaveBeenCalled()
        expect(controls.sessions[0].engine).toBe(warmed)
        await dictation.close()
        expect(dispose).toHaveBeenCalledOnce()
    })

    it('disposes a stale warmup when reset runs before initialization finishes', async () => {
        const gate = Promise.withResolvers<void>()
        const initialize = vi.spyOn(TinyAsrEngine.prototype, 'initialize').mockReturnValue(gate.promise)
        vi.spyOn(TinyAsrEngine.prototype, 'loadModel').mockResolvedValue()
        const dispose = vi.spyOn(TinyAsrEngine.prototype, 'dispose').mockResolvedValue()
        const dictation = new Dictation(config(), {} as never)
        const warming = dictation.preload(
            options({ engine: 'tinyasr', privacyMode: false, idleTimeout: 60 }),
            new AbortController().signal,
        )
        await Promise.resolve()
        expect(initialize).toHaveBeenCalledOnce()

        await dictation.reset()
        expect(dispose).toHaveBeenCalledOnce()
        gate.resolve()
        await expect(warming).resolves.toBeUndefined()
        expect(controls.sessions).toHaveLength(0)
    })

    it('releases a failed warmup and permits a clean retry', async () => {
        const initialize = vi
            .spyOn(TinyAsrEngine.prototype, 'initialize')
            .mockRejectedValueOnce(new Error('warmup failed'))
            .mockResolvedValueOnce()
        const loadModel = vi.spyOn(TinyAsrEngine.prototype, 'loadModel').mockResolvedValue()
        const dispose = vi.spyOn(TinyAsrEngine.prototype, 'dispose').mockResolvedValue()
        const dictation = new Dictation(config(), {} as never)
        const warmOptions = options({ engine: 'tinyasr', privacyMode: false, idleTimeout: 60 })

        await expect(dictation.preload(warmOptions, new AbortController().signal)).rejects.toThrow(
            'warmup failed',
        )
        expect(dispose).toHaveBeenCalledOnce()
        await dictation.preload(warmOptions, new AbortController().signal)
        expect(initialize).toHaveBeenCalledTimes(2)
        expect(loadModel).toHaveBeenCalledOnce()
    })

    it('expires an unused warmup engine after its idle timeout', async () => {
        vi.useFakeTimers()
        try {
            const dispose = vi.spyOn(TinyAsrEngine.prototype, 'dispose').mockResolvedValue()
            vi.spyOn(TinyAsrEngine.prototype, 'initialize').mockResolvedValue()
            vi.spyOn(TinyAsrEngine.prototype, 'loadModel').mockResolvedValue()
            const dictation = new Dictation(config(), {} as never)
            await dictation.preload(
                options({ engine: 'tinyasr', privacyMode: false, idleTimeout: 1 }),
                new AbortController().signal,
            )
            expect(dispose).not.toHaveBeenCalled()

            vi.advanceTimersByTime(1000)
            await Promise.resolve()
            expect(dispose).toHaveBeenCalledOnce()
        } finally {
            vi.useRealTimers()
        }
    })
})

it('shares pending preload progress and suppresses a late microphone start on interruption', async () => {
    const gate = Promise.withResolvers<void>()
    const init = vi.spyOn(TinyAsrEngine.prototype, 'initialize').mockResolvedValue()
    vi.spyOn(TinyAsrEngine.prototype, 'loadModel').mockReturnValue(gate.promise)
    const dispose = vi.spyOn(TinyAsrEngine.prototype, 'dispose').mockResolvedValue()
    const dictation = new Dictation(config(), {} as never)
    const opts = options({ engine: 'tinyasr', privacyMode: false, idleTimeout: 10 })
    const warming = dictation.preload(opts, new AbortController().signal)
    await settle()
    const [hooks] = init.mock.calls[0]
    hooks.onProgress(1, 5)
    hooks.onPartial('unused')
    const target = field()
    const progress = vi.fn()
    target.element.addEventListener('voice-input:model-progress', progress)
    dictation.open(target, opts)
    hooks.onProgress(2, 5)
    expect(progress).toHaveBeenCalledOnce()
    expect(controls.dialogs[0].progressValue).toHaveBeenCalledWith(2, 5)
    dictation.interrupt()
    gate.resolve()
    await warming
    await settle()
    expect(controls.sessions).toHaveLength(0)
    expect(dispose).toHaveBeenCalledOnce()
})
