import { describe, expect, it, vi } from 'vitest'
import { BilingualPreview } from '../../resources/js/engines/BilingualPreview'
import { RATE } from '../../resources/js/engines/dictationBoundaries'

const drain = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

function setup(combine: ConstructorParameters<typeof BilingualPreview>[2]) {
    const emit = vi.fn()
    const controller = new AbortController()
    const engines = {
        ar: { previewWords: [{ text: 'طلبت', start: 0, end: 0.4 }], detect: vi.fn(), decodeSection: vi.fn() },
        en: {
            previewWords: [{ text: 'Sony', start: 0.4, end: 0.8 }],
            detect: vi.fn().mockResolvedValue('en'),
            decodeSection: vi.fn().mockResolvedValue('Sony'),
        },
    }
    const preview = new BilingualPreview(engines, 'ar', combine, emit, controller.signal)
    const audio = new Float32Array(RATE * 16).fill(0.5)
    function push(seconds: number, changed = true) {
        if (changed) preview.changed()
        preview.update(audio, Math.round(seconds * RATE))
    }
    return { preview, controller, emit, engines, push, audio }
}

describe('live Arabic and English preview', () => {
    it('combines the latest pair, caches unchanged spans and skips intermediate work on a busy worker', async () => {
        const release = Promise.withResolvers<void>()
        const combine = vi.fn<ConstructorParameters<typeof BilingualPreview>[2]>(
            async ({ ar, en }, clip, decoder) => {
                await release.promise
                const part = clip.subarray(6400, 12800)
                await decoder.detect(part)
                await decoder.decode('en', part)
                return { text: ar.text + ' ' + en.text }
            },
        )
        const { push, emit, engines } = setup(combine)
        push(1)
        engines.en.previewWords[0].text = 'So'
        push(1.4)
        engines.en.previewWords[0].text = 'Sony Pro'
        push(1.8)
        expect(combine).toHaveBeenCalledTimes(1)
        release.resolve()
        await drain()
        push(1.9, false)
        await drain()
        expect(emit.mock.calls).toEqual([['طلبت Sony'], ['طلبت Sony Pro']])
        expect(engines.en.detect).toHaveBeenCalledTimes(1)
        expect(engines.en.decodeSection).toHaveBeenCalledTimes(1)
    })

    it('holds a transient loss of one language but eventually accepts a sustained correction', async () => {
        let text = 'طلبت Sony'
        const { push, emit } = setup(async () => ({ text }))
        push(1)
        await drain()
        text = 'طلبت'
        push(1.4)
        await drain()
        expect(emit).toHaveBeenCalledTimes(1)
        push(1.9, false)
        await drain()
        push(2.4, false)
        await drain()
        expect(emit.mock.calls).toEqual([['طلبت Sony'], ['طلبت']])
    })

    it('uses aligned streaming words instead of blocking the microphone on long phrases', async () => {
        const { push, emit, engines } = setup(async ({ ar }, clip, decoder) => ({
            text: ar.text + ' ' + (await decoder.decode('en', clip.subarray(6000))),
        }))
        push(4)
        await drain()
        expect(engines.en.decodeSection).not.toHaveBeenCalled()
        expect(emit).toHaveBeenCalledWith('طلبت Sony')
    })

    it('keeps a short decoded word when the following silence grows beyond the live limit', async () => {
        const { push, emit, engines, audio } = setup(async ({ ar }, clip, decoder) => ({
            text: ar.text + ' ' + (await decoder.decode('en', clip.subarray(6400))),
        }))
        engines.en.previewWords = []
        audio.fill(0, RATE)
        push(3)
        await drain()
        push(4)
        await drain()
        expect(engines.en.decodeSection).toHaveBeenCalledTimes(1)
        expect(engines.en.decodeSection.mock.calls[0][0]).toHaveLength(0.8 * RATE)
        expect(emit.mock.calls).toEqual([['طلبت Sony']])
    })

    it('advances the bounded window at a word boundary and preserves the earlier display once', async () => {
        const { push, emit, engines } = setup(async ({ ar }, clip) => {
            expect(clip.length).toBeLessThanOrEqual(12 * RATE)
            return { text: ar.text }
        })
        engines.ar.previewWords.push(
            { text: 'Sony', start: 7.7, end: 8.2 },
            { text: 'اليوم', start: 12, end: 12.4 },
        )
        push(13)
        await drain()
        push(13.1, false)
        await drain()
        expect(emit.mock.calls).toEqual([['طلبت Sony اليوم']])
    })

    it('uses the preferred reading after a failed preview and can recover on the next update', async () => {
        const combine = vi
            .fn()
            .mockRejectedValueOnce(new Error('preview'))
            .mockResolvedValue({ text: 'طلبت Sony' })
        const { push, emit } = setup(combine)
        push(1)
        await drain()
        push(1.1)
        await drain()
        expect(emit.mock.calls).toEqual([['طلبت']])
        push(1.4, false)
        await drain()
        expect(emit).toHaveBeenLastCalledWith('طلبت Sony')
    })

    it.each(['dispose', 'abort'])('drops late results and wipes the audio snapshot on %s', async (mode) => {
        const release = Promise.withResolvers<void>()
        let snapshot: Float32Array | undefined
        const { push, emit, preview, controller, audio, engines } = setup(async (_, clip, decoder) => {
            snapshot = clip
            await release.promise
            await decoder.detect(clip)
            return { text: 'طلبت Sony' }
        })
        push(1)
        if (mode === 'dispose') preview.dispose()
        else controller.abort()
        release.resolve()
        await drain()
        expect(snapshot?.every((sample) => sample === 0)).toBe(true)
        expect(audio[0]).toBe(0.5)
        expect(engines.en.detect).not.toHaveBeenCalled()
        expect(emit).not.toHaveBeenCalled()
    })
})
