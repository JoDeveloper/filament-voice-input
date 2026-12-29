// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { VoiceDialog } from '../../resources/js/ui/VoiceDialog'
import type { InsertMode, VoiceConfig, VoiceOptions } from '../../resources/js/types'

const messageKeys = [
    'language',
    'arabic',
    'english',
    'privacy',
    'preparing',
    'downloading',
    'unit',
    'ready',
    'local',
    'listening',
    'paused',
    'processing',
    'review',
    'reviewHint',
    'speak',
    'cancel',
    'pause',
    'resume',
    'stop',
    'insert',
    'replace',
    'append',
    'replaceSelection',
    'copy',
    'copied',
    'copyFailed',
    'again',
    'restore',
    'retry',
    'processingFailed',
    'maximum',
    'numericReview',
    'numericSuggestions',
    'numericSuggestion',
    'numericArrow',
    'recognitionMismatch',
    'firstReading',
    'startNow',
    'disconnected',
    'permissionDenied',
    'denied',
    'unavailable',
    'busy',
    'worklet',
    'insecure',
    'interrupted',
    'download',
    'missing',
    'corrupted',
    'worker',
    'timeout',
    'memory',
    'unsupported',
]

function messages(): Record<string, string> {
    return Object.fromEntries(messageKeys.map((key) => [key, key]))
}

function config(locale = 'ar'): VoiceConfig {
    return {
        baseUrl: '/',
        locale,
        messages: messages(),
        manifest: {
            revision: 'test',
            models: {},
            assets: {
                wasm: { file: 'wasm', bytes: 1, sha256: 'a'.repeat(64) },
                worker: { file: 'worker', bytes: 1, sha256: 'b'.repeat(64) },
                worklet: { file: 'worklet', bytes: 1, sha256: 'c'.repeat(64) },
                js: { file: 'js', bytes: 1, sha256: 'd'.repeat(64) },
                css: { file: 'css', bytes: 1, sha256: 'e'.repeat(64) },
            },
        },
    }
}

function options(overrides: Partial<VoiceOptions> = {}): VoiceOptions {
    return {
        language: 'ar',
        languages: ['ar', 'en'],
        engine: 'tinyasr',
        offline: true,
        autoPunctuation: false,
        arabicNormalization: true,
        normalizeNumbers: false,
        numberStyle: 'western',
        commands: false,
        commandPrefix: '',
        dictionary: {},
        insertMode: 'cursor',
        maxDuration: 180,
        autoStopSilence: 5,
        showTimer: true,
        showWaveform: true,
        reviewBeforeInsert: true,
        confirmBeforeReplace: true,
        iconSvg: undefined,
        color: 'primary',
        tooltip: undefined,
        shortcut: undefined,
        debug: false,
        noiseSuppression: true,
        echoCancellation: true,
        autoGainControl: true,
        idleTimeout: 300,
        privacyMode: true,
        preload: false,
        ...overrides,
    }
}

type TestActions = {
    cancel(): void
    pause(): void
    resume(): void
    stop(): void
    again(language: string): void
    insert(text: string, mode: InsertMode): void
}

const panels = new Set<VoiceDialog>()

function createDialog(
    optionOverrides: Partial<VoiceOptions> = {},
    actionOverrides: Partial<TestActions> = {},
) {
    const actions = {
        cancel: vi.fn(),
        pause: vi.fn(),
        resume: vi.fn(),
        stop: vi.fn(),
        again: vi.fn(),
        insert: vi.fn(),
        ...actionOverrides,
    }
    const dialog = new VoiceDialog(config(), options(optionOverrides), actions)
    panels.add(dialog)
    const roots = document.querySelectorAll<HTMLDivElement>('.fvi-inline')
    const root = roots.item(roots.length - 1)
    return { dialog, root, actions }
}

afterEach(() => {
    for (const panel of panels) panel.close()
    panels.clear()
    document.body.replaceChildren()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
})

describe('VoiceDialog public API', () => {
    it('constructs an accessible inline Arabic group and starts in preparing state', () => {
        const { root } = createDialog()

        expect(root.getAttribute('role')).toBe('group')
        expect(document.querySelector('dialog')).toBeNull()
        expect(root.dir).toBe('rtl')
        expect(root.lang).toBe('ar')
        expect(root.getAttribute('aria-labelledby')).toBe('fvi-heading')
        expect(root.getAttribute('aria-describedby')).toBe('fvi-caption')
        expect(root.querySelector('[role="alert"]')).not.toBeNull()
        expect(root.querySelector('[role="status"]')).not.toBeNull()
        expect(root.querySelector('h2')?.getAttribute('aria-live')).toBe('polite')
        expect(root.dataset.state).toBe('preparing')
        expect(root.querySelector('progress')?.getAttribute('aria-label')).toBe('downloading')
        expect(root.querySelector('[data-voice-action="cancel"]')).not.toBeNull()
    })

    it('cancels inline recording without closing the host modal on Escape', () => {
        const { root, actions, dialog } = createDialog()
        const outerKeydown = vi.fn()
        document.body.addEventListener('keydown', outerKeydown)
        const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
        root.dispatchEvent(escape)
        expect(escape.defaultPrevented).toBe(true)
        expect(actions.cancel).toHaveBeenCalledOnce()
        expect(outerKeydown).not.toHaveBeenCalled()
        root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
        expect(outerKeydown).toHaveBeenCalledOnce()
        dialog.close()
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        expect(actions.cancel).toHaveBeenCalledOnce()
        document.body.removeEventListener('keydown', outerKeydown)
    })

    it('chooses a language, focuses the select, and starts the selected locale', () => {
        const { dialog, root, actions } = createDialog()
        dialog.choose()

        const select = root.querySelector<HTMLSelectElement>('select')!
        expect(root.dataset.state).toBe('language')
        expect(select.getAttribute('aria-label')).toBe('language')
        expect([...select.options].map((option) => option.value)).toEqual(['ar', 'en'])
        expect([...select.options].map((option) => option.text)).toEqual(['arabic', 'english'])
        expect(document.activeElement).toBe(select)
        select.value = 'en'
        root.querySelector<HTMLButtonElement>('[data-voice-action="startNow"]')!.click()
        expect(actions.again).toHaveBeenCalledWith('en')
    })

    it('keeps English text independent of the UI locale and Arabic number suggestions', () => {
        const { dialog, root } = createDialog({ language: 'en_US' })
        dialog.recording(false)
        dialog.preview('Please')
        expect(root.querySelector('.fvi-partial')?.getAttribute('lang')).toBe('en-US')
        dialog.review('Please call', 'Please call', false, false)
        const value = root.querySelector<HTMLTextAreaElement>('textarea')!
        expect(value.lang).toBe('en-US')
        expect(value.dir).toBe('auto')
        value.value = 'Please call zero eight'
        value.dispatchEvent(new Event('input'))
        expect(root.dataset.numericReview).toBe('true')
        value.value = 'Please call صفر ثمانية'
        value.dispatchEvent(new Event('input'))
        expect(root.querySelector('[data-voice-action="replaceNumber"]')).toBeNull()
    })

    it('keeps the picker limited to Arabic and English', () => {
        const { root, dialog } = createDialog({ language: 'ar', languages: ['ar', 'en'] })
        dialog.choose()
        const select = root.querySelector<HTMLSelectElement>('select')!
        expect([...select.options].map((option) => option.value)).toEqual(['ar', 'en'])
        expect([...select.options].map((option) => option.text)).toEqual(['arabic', 'english'])
    })

    it('prepares and reports actual model progress', () => {
        const { dialog, root } = createDialog()
        dialog.preparing()
        dialog.progressValue(5242880, 10485760)

        const progress = root.querySelector<HTMLProgressElement>('progress')!
        expect(root.dataset.state).toBe('preparing')
        expect(progress.max).toBe(10485760)
        expect(progress.value).toBe(5242880)
        expect(root.querySelector('.fvi-hint')?.textContent).toBe('downloading')
        expect(root.querySelector('.fvi-download')?.textContent).toContain('50%')
        expect(root.querySelector('.fvi-download')?.textContent).toContain('5.0 / 10.0 unit')

        const before = progress.value
        dialog.progressValue(1, 0)
        expect(progress.value).toBe(before)
    })

    it('transitions to ready, processing, and timed states', () => {
        const { dialog, root } = createDialog()
        dialog.ready()
        expect(root.dataset.state).toBe('ready')
        expect(root.querySelector('h2')?.textContent).toBe('ready')
        dialog.time(65)
        expect(root.querySelector('.fvi-time')?.textContent).toBe('01:05')
        dialog.recording(false)
        dialog.preview('نص مؤقت')
        expect(root.querySelector('.fvi-partial')?.textContent).toBe('نص مؤقت')
        dialog.preview('')
        expect(root.querySelector('.fvi-partial')?.textContent).toBe('speak')
        dialog.processing()
        expect(root.dataset.state).toBe('processing')
        expect(root.querySelector('.fvi-content .fvi-partial')).not.toBeNull()
    })

    it('renders recording controls, waveform levels, pause/resume focus, and stop actions', () => {
        const { dialog, root, actions } = createDialog()
        dialog.recording(false)
        expect(root.dataset.state).toBe('listening')
        expect(root.querySelector('[data-voice-action="stop"]')).not.toBeNull()
        expect(root.querySelector('[data-voice-action="pause"]')).not.toBeNull()
        expect(root.querySelectorAll('.fvi-wave i')).toHaveLength(14)
        expect(root.querySelector('.fvi-partial')?.getAttribute('dir')).toBe('auto')
        root.querySelector<HTMLButtonElement>('[data-voice-action="stop"]')!.click()
        expect(actions.stop).toHaveBeenCalledOnce()

        dialog.level(0.8)
        expect(root.querySelector('.fvi-wave i')?.getAttribute('style')).toContain('scaleY')
        const pause = root.querySelector<HTMLButtonElement>('[data-voice-action="pause"]')!
        pause.focus()
        dialog.recording(true)
        expect(root.dataset.state).toBe('paused')
        expect(root.querySelector('[data-voice-action="resume"]')).not.toBeNull()
        expect(document.activeElement?.getAttribute('data-voice-action')).toBe('resume')
        root.querySelector<HTMLButtonElement>('[data-voice-action="resume"]')!.click()
        expect(actions.resume).toHaveBeenCalledOnce()

        const hidden = createDialog({ showWaveform: false })
        hidden.dialog.recording(false)
        expect(hidden.root.querySelector('.fvi-wave')).toBeNull()
        hidden.dialog.level(1)
    })

    it('warns with a specific message and falls back to processing failure', () => {
        const { dialog, root } = createDialog()
        dialog.warn('permissionDenied')
        expect(root.querySelector('.fvi-warning')?.textContent).toBe('permissionDenied')
        dialog.warn('unknown-code')
        expect(root.querySelector('.fvi-warning')?.textContent).toBe('processingFailed')
    })

    it('reviews text with safe copy, restore, insert modes, and selection action', async () => {
        const clipboard = vi.fn(async () => {})
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: clipboard } })
        const { dialog, root, actions } = createDialog({ insertMode: 'replace' })
        dialog.review('نص منسوخ', 'النص الأصلي', true, true, true)

        const value = root.querySelector<HTMLTextAreaElement>('.fvi-transcript')!
        expect(root.dataset.state).toBe('review')
        expect(root.dataset.numericReview).toBe('true')
        expect(value.value).toBe('نص منسوخ')
        expect(value.dir).toBe('auto')
        expect(value.getAttribute('aria-label')).toBe('review')
        expect(document.activeElement).toBe(value)
        expect(root.querySelector('.fvi-warning')?.textContent).toContain('maximum')
        expect(root.querySelector('.fvi-warning')?.textContent).toContain('numericReview')

        await root.querySelector<HTMLButtonElement>('[data-voice-action="copy"]')!.click()
        expect(clipboard).toHaveBeenCalledWith('نص منسوخ')
        expect(root.querySelector('[data-voice-action="copy"]')?.textContent).toBe('copied')
        value.value = 'تعديل'
        value.dispatchEvent(new Event('input'))
        expect(root.querySelector('[data-voice-action="copy"]')?.textContent).toBe('copy')
        root.querySelector<HTMLButtonElement>('[data-voice-action="restore"]')!.click()
        expect(value.value).toBe('النص الأصلي')
        expect(document.activeElement).toBe(value)

        root.querySelector<HTMLButtonElement>('[data-voice-action="replace"]')!.click()
        root.querySelector<HTMLButtonElement>('[data-voice-action="append"]')!.click()
        root.querySelector<HTMLButtonElement>('[data-voice-action="replaceSelection"]')!.click()
        expect(actions.insert).toHaveBeenNthCalledWith(1, 'النص الأصلي', 'replace')
        expect(actions.insert).toHaveBeenNthCalledWith(2, 'النص الأصلي', 'append')
        expect(actions.insert).toHaveBeenNthCalledWith(3, 'النص الأصلي', 'replaceSelection')
        root.querySelector<HTMLButtonElement>('[data-voice-action="again"]')!.click()
        expect(actions.again).toHaveBeenCalledWith('ar')
    })

    it('renders append mode without a duplicate append action and restores raw text only when different', () => {
        const { dialog, root, actions } = createDialog({ insertMode: 'append' })
        dialog.review('same', 'same', false, false)
        expect(root.querySelector('[data-voice-action="insert"]')).not.toBeNull()
        expect(root.querySelector('[data-voice-action="restore"]')).toBeNull()
        root.querySelector<HTMLButtonElement>('[data-voice-action="insert"]')!.click()
        expect(actions.insert).toHaveBeenCalledWith('same', 'append')
    })

    it('offers an explicit replacement for a spoken Arabic number and avoids stale offsets', () => {
        const { dialog, root } = createDialog({ numberStyle: 'western' })
        dialog.review('قيمة العقد 150 ألف ريال', 'قيمة العقد 150 ألف ريال', false, false, true)

        const value = root.querySelector<HTMLTextAreaElement>('.fvi-transcript')!
        const suggestion = root.querySelector<HTMLButtonElement>('[data-voice-action="replaceNumber"]')!
        expect(suggestion).not.toBeNull()
        expect(suggestion.textContent).toContain('150 ألف')
        expect(suggestion.textContent).toContain('150000')

        value.value = 'تعديل 150 ألف ريال'
        suggestion.click()
        expect(value.value).toBe('تعديل 150 ألف ريال')

        root.querySelector<HTMLButtonElement>('[data-voice-action="replaceNumber"]')!.click()
        expect(value.value).toBe('تعديل 150000 ريال')
        expect(document.activeElement).toBe(value)
    })

    it.each([
        ['arabic', '٠٠٩٢'],
        ['persian', '۰۰۹۲'],
    ] as const)('applies the %s digit preference in review only', (numberStyle, digits) => {
        const { dialog, root, actions } = createDialog({ numberStyle })
        const text = 'رقم الملف صفر صفر تسعة اثنين'
        dialog.review(text, text, false, false, true)
        root.querySelector<HTMLButtonElement>('[data-voice-action="replaceNumber"]')!.click()
        expect(root.querySelector<HTMLTextAreaElement>('.fvi-transcript')?.value).toBe('رقم الملف ' + digits)
        expect(actions.insert).not.toHaveBeenCalled()
        root.querySelector<HTMLButtonElement>('[data-voice-action="restore"]')!.click()
        expect(root.querySelector<HTMLTextAreaElement>('.fvi-transcript')?.value).toBe(text)
    })
    it('shows a safe first-reading mismatch and restores that reading', () => {
        const { dialog, root } = createDialog()
        dialog.review('النص المقترح', 'النص الخام', false, false, false, 'قراءة <أولى>')

        expect(root.querySelector('.fvi-recognition-mismatch')?.textContent).toContain('firstReading')
        expect(root.querySelector('.fvi-recognition-reading')?.textContent).toBe('قراءة <أولى>')
        expect(root.querySelector('.fvi-warning')?.textContent).toContain('recognitionMismatch')
        root.querySelector<HTMLButtonElement>('[data-voice-action="restore"]')!.click()
        expect(root.querySelector<HTMLTextAreaElement>('.fvi-transcript')?.value).toBe('قراءة <أولى>')
    })

    it('renders a focused retry action after failure and closes with cleanup', () => {
        const { dialog, root, actions } = createDialog()
        dialog.error('permissionDenied')
        expect(root.dataset.state).toBe('processingFailed')
        expect(root.querySelector('.fvi-warning')?.textContent).toBe('permissionDenied')
        expect(document.activeElement?.getAttribute('data-voice-action')).toBe('retry')
        root.querySelector<HTMLButtonElement>('[data-voice-action="retry"]')!.click()
        expect(actions.again).toHaveBeenCalledWith('ar')

        dialog.close()
        expect(document.querySelector('.fvi-inline')).toBeNull()
        expect(root.isConnected).toBe(false)
    })
})

it('checks both active languages when reviewing edited mixed-language text', () => {
    const { dialog, root } = createDialog({ language: 'ar', languages: ['ar', 'en'] })
    dialog.showLanguages(['ar', 'en'])
    dialog.review('ملاحظة', 'ملاحظة', false, false, false)
    const value = root.querySelector<HTMLTextAreaElement>('.fvi-transcript')!
    value.value = 'invoice ID'
    value.dispatchEvent(new Event('input'))
    expect(root.dataset.numericReview).toBe('true')
})

it('checks Arabic numeric cues in edited text when English is the preferred language', () => {
    const { dialog, root } = createDialog({ language: 'en', languages: ['ar', 'en'] })
    dialog.showLanguages(['ar', 'en'])
    dialog.review('note', 'note', false, false, false)
    const value = root.querySelector<HTMLTextAreaElement>('.fvi-transcript')!
    value.value = 'رقم المعاملة'
    value.dispatchEvent(new Event('input'))
    expect(root.dataset.numericReview).toBe('true')
})

it('offers Arabic spoken-number suggestions when English is preferred in mixed mode', () => {
    const { dialog, root } = createDialog({ language: 'en', languages: ['ar', 'en'] })
    dialog.showLanguages(['ar', 'en'])
    dialog.review('note', 'note', false, false, false)
    const value = root.querySelector<HTMLTextAreaElement>('.fvi-transcript')!
    value.value = 'صفر صفر اثنان ثمانية'
    value.dispatchEvent(new Event('input'))

    expect(root.dataset.numericReview).toBe('true')
    expect(root.querySelector('[data-voice-action="replaceNumber"]')?.textContent).toContain('→ 0')
})

it('offers number review when a user adds a number to an initially nonnumeric transcript', () => {
    const { dialog, root, actions } = createDialog()
    dialog.review('الرقم معروف', 'الرقم معروف', false, false, false)
    const value = root.querySelector<HTMLTextAreaElement>('.fvi-transcript')!
    value.value = 'رقم المعاملة صفر صفر اثنان ثمانية'
    value.dispatchEvent(new Event('input'))
    expect(root.dataset.numericReview).toBe('true')
    expect(root.querySelector('.fvi-warning')?.textContent).toContain('numericReview')
    root.querySelector<HTMLButtonElement>('[data-voice-action="replaceNumber"]')!.click()
    expect(value.value).toBe('رقم المعاملة 0028')
    expect(actions.insert).not.toHaveBeenCalled()
    root.querySelector<HTMLButtonElement>('[data-voice-action="restore"]')!.click()
    expect(value.value).toBe('الرقم معروف')
})
