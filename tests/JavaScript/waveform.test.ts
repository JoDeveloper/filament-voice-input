// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { VoiceWaveform } from '../../resources/js/ui/VoiceWaveform'

describe('VoiceWaveform', () => {
    const waveforms: VoiceWaveform[] = []

    afterEach(() => {
        waveforms.splice(0).forEach((waveform) => waveform.dispose())
        vi.restoreAllMocks()
    })

    function createWaveform() {
        const waveform = new VoiceWaveform()
        waveforms.push(waveform)
        return waveform
    }

    it('builds a compact accessible meter with a short bar history', () => {
        const waveform = createWaveform()

        expect(waveform.element.className).toBe('fvi-wave')
        expect(waveform.element.getAttribute('aria-hidden')).toBe('true')
        expect(waveform.element.children).toHaveLength(14)
        expect([...waveform.element.children].every((bar) => bar.tagName === 'I')).toBe(true)
        expect(waveform.element.dataset.active).toBe('false')
    })

    it('accepts real levels only while active and keeps the last level in the history', () => {
        let frameCallback: FrameRequestCallback | undefined
        const requestFrame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
            frameCallback = callback
            return 1
        })
        const waveform = createWaveform()

        waveform.level(1)
        expect(waveform.element.children[13].getAttribute('style')).toBe('transform: scaleY(0.08);')

        waveform.start()
        waveform.level(1)
        frameCallback?.(0)
        const liveStyle = waveform.element.children[13].getAttribute('style') ?? ''
        expect(liveStyle).toMatch(/scaleY\(0\.62/)
        expect(requestFrame).toHaveBeenCalledTimes(1)

        waveform.level(0)
        frameCallback?.(0)
        const quietStyle = waveform.element.children[13].getAttribute('style') ?? ''
        expect(quietStyle).toMatch(/scaleY\(0\.471/)
        expect(waveform.element.children[0].getAttribute('style')).toBe('transform: scaleY(0.08);')
    })

    it('leaves the meter still for reduced motion', () => {
        vi.stubGlobal('matchMedia', () => ({ matches: true }))
        try {
            const frame = vi.spyOn(window, 'requestAnimationFrame')
            const waveform = createWaveform()
            waveform.start()
            waveform.level(1)
            expect(frame).not.toHaveBeenCalled()
        } finally {
            vi.unstubAllGlobals()
        }
    })

    it('cancels pending work and resets when stopped', () => {
        let callback: FrameRequestCallback | undefined
        const cancelFrame = vi.spyOn(window, 'cancelAnimationFrame')
        vi.spyOn(window, 'requestAnimationFrame').mockImplementation((next) => {
            callback = next
            return 9
        })
        const waveform = createWaveform()
        waveform.start()
        waveform.level(1)
        waveform.stop()

        expect(cancelFrame).toHaveBeenCalledWith(9)
        expect(callback).toBeDefined()
        expect(waveform.element.dataset.active).toBe('false')
        expect(
            [...waveform.element.children].every(
                (bar) => bar.getAttribute('style') === 'transform: scaleY(0.08);',
            ),
        ).toBe(true)

        waveform.level(1)
        expect(cancelFrame).toHaveBeenCalledTimes(1)
    })

    it('does not update hidden tabs and clears stale levels when visible again', () => {
        let frameCallback: FrameRequestCallback | undefined
        vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
            frameCallback = callback
            return 1
        })
        let hidden = false
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
        const waveform = createWaveform()
        waveform.start()
        waveform.level(1)
        frameCallback?.(0)
        const visible = waveform.element.children[13].getAttribute('style')
        hidden = true
        document.dispatchEvent(new Event('visibilitychange'))
        waveform.level(1)
        expect(waveform.element.children[13].getAttribute('style')).not.toBe(visible)
        hidden = false
        document.dispatchEvent(new Event('visibilitychange'))
        expect(waveform.element.children[13].getAttribute('style')).toBe('transform: scaleY(0.08);')
    })
})
