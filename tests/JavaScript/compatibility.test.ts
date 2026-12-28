// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BrowserCompatibility, matchesShortcut } from '../../resources/js/BrowserCompatibility'
import { button, el, errorCode, icon, notify } from '../../resources/js/ui/elements'

const request = vi.fn()
beforeEach(() => {
    vi.stubGlobal('isSecureContext', true)
    vi.stubGlobal('crypto', { subtle: { digest: vi.fn() } })
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: request }, onLine: true })
    vi.stubGlobal('HTMLDialogElement', undefined)
    vi.stubGlobal('URL', { createObjectURL: vi.fn(), revokeObjectURL: vi.fn() })
    for (const key of ['Worker', 'AudioContext', 'AudioWorkletNode', 'DecompressionStream'])
        vi.stubGlobal(key, class {})
})

afterEach(() => {
    document.body.replaceChildren()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
})

it('checks capabilities without initiating microphone capture or a network request', () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    expect(BrowserCompatibility.issue()).toBeNull()
    expect(request).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
})

it.each([
    ['isSecureContext', false, 'insecure'],
    ['WebAssembly', undefined, 'unsupported'],
    ['WebAssembly', { validate: (): boolean => false }, 'unsupported'],
    [
        'WebAssembly',
        {
            validate: () => {
                throw new Error('disabled')
            },
        },
        'unsupported',
    ],
    ['Worker', undefined, 'unsupported'],
    ['URL', {}, 'unsupported'],
    ['crypto', { subtle: {} }, 'unsupported'],
    ['DecompressionStream', undefined, 'unsupported'],
    ['AudioWorkletNode', undefined, 'worklet'],
    ['AudioContext', undefined, 'worklet'],
    ['navigator', { mediaDevices: {} }, 'unavailable'],
] as const)('reports an unavailable %s before starting a session', (key, value, expected) => {
    vi.stubGlobal(key, value)
    expect(BrowserCompatibility.issue()).toBe(expected)
    expect(request).not.toHaveBeenCalled()
})

it('requires one exact non-modifier key and ignores repeats and IME composition', () => {
    const key = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true })
    expect(matchesShortcut(' Ctrl + K ', key)).toBe(true)
    for (const bad of ['Ctrl+K+X', 'Ctrl+K+', 'Ctrl+Ctrl+K', 'Ctrl', 'Shift+K', 'K']) {
        expect(matchesShortcut(bad, key)).toBe(false)
    }
    for (const extra of [{ repeat: true }, { isComposing: true }, { metaKey: true }]) {
        expect(
            matchesShortcut('Ctrl+K', new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, ...extra })),
        ).toBe(false)
    }
})

it('keeps localized button and toast text literal and isolates newer notifications', () => {
    vi.useFakeTimers()
    const action = vi.fn()
    const control = button('<b>تراجع</b>', 'undo', action, 'primary')
    expect(control.type).toBe('button')
    expect(control.children).toHaveLength(0)
    expect(control.classList.contains('fvi-primary')).toBe(true)
    control.click()
    expect(action).toHaveBeenCalledOnce()
    expect(el('span', 'label', 'نص').textContent).toBe('نص')
    notify('قديم')
    notify('تم الإدراج', action, 'تراجع')
    vi.advanceTimersByTime(5000)
    expect(document.querySelectorAll('[role=status]')).toHaveLength(1)
    document.querySelector<HTMLButtonElement>('[data-voice-action=undo]')!.click()
    expect(action).toHaveBeenCalledTimes(2)
    expect(document.querySelector('.fvi-toast')).toBeNull()
})

it('copies only icon geometry, falling back to the microphone on malformed markup', () => {
    const svg = icon(
        '<svg viewBox="0 0 10 10" fill="currentColor"><title>ignored</title><path d="M1 1" class="extra"/></svg>',
    )
    expect(svg.children).toHaveLength(1)
    expect(svg.firstElementChild?.getAttributeNames()).toEqual(['d'])
    expect(svg.getAttribute('fill')).toBe('currentColor')
    expect(icon('malformed').outerHTML).toBe(icon().outerHTML)
})

it.each([
    ['NotAllowedError', 'denied'],
    ['NotReadableError', 'busy'],
    ['NotFoundError', 'unavailable'],
    ['AbortError', 'interrupted'],
    ['QuotaExceededError', 'storage'],
    ['TimeoutError', 'timeout'],
    ['RuntimeError', 'memory'],
    ['unmapped', 'processingFailed'],
])('maps %s to a localized error without exposing exception details', (name, expected) => {
    expect(errorCode(new DOMException('internal detail', name), {})).toBe(expected)
})

it.each([
    ['missingAsset', 'missingAsset'],
    ['network', 'download'],
    ['integrity', 'corrupted'],
    ['unsupported', 'unsupported'],
    ['languageUnsupported', 'languageUnsupported'],
])('maps model error %s to the safe message key %s', (name, expected) => {
    expect(errorCode(Object.assign(new Error('technical detail'), { code: name }), {})).toBe(expected)
})

it('maps a network failure to the offline message when the browser is offline', () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
    expect(errorCode(Object.assign(new Error('connection detail'), { code: 'network' }), {})).toBe('offline')
})
