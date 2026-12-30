import { afterEach, describe, expect, it, vi } from 'vitest'
import { combineDictation } from '../../resources/js/engines/combineDictation'
import type { Word } from '../../resources/js/engines/TinyAsrRuntime'
import { TranscriptManager } from '../../resources/js/engines/TranscriptManager'
import { BilingualEngine } from '../../resources/js/engines/BilingualEngine'
import { TinyAsrEngine } from '../../resources/js/engines/TinyAsrEngine'
import type { Language } from '../../resources/js/voice-to-form/bilingual'

function reading(...words: Word[]) {
    const manager = new TranscriptManager()
    manager.apply({ type: 'commit', words })
    return { words, text: manager.finalText, originalText: manager.originalText }
}

const audio = new Float32Array(16000 * 3)
audio.fill(0.1, 0, 14400)
audio.fill(-0.1, 17600, 30400)
audio.fill(0.1, 33600)
const ar = reading({ text: 'اشتريت', start: 0, end: 0.8 }, { text: 'أمس', start: 2.2, end: 2.8 })
const en = reading({ text: 'Ishtereit', start: 0, end: 2.8 })
const identify = async (samples: Float32Array): Promise<Language> =>
    samples[Math.floor(samples.length / 2)] < 0 && samples.length < 32000 ? 'en' : 'ar'

describe('free dictation in two languages', () => {
    it('recovers an omitted name between Arabic words even on the English interface', async () => {
        const decode = vi.fn().mockResolvedValue('Blue Rose')
        const result = await combineDictation({ ar, en }, 'en', audio, identify, decode)
        expect(result.text).toBe('اشتريت Blue Rose أمس')
        expect(decode).toHaveBeenCalledTimes(1)
        expect(decode).toHaveBeenCalledWith('en', expect.any(Float32Array))
    })

    it('replaces a phonetic reading in place and keeps the first numeric reading for review', async () => {
        const ar = reading(
            { text: 'طلبت', start: 0, end: 0.7 },
            { text: 'بلو', start: 1.2, end: 1.5 },
            { text: 'روز', start: 1.5, end: 1.8 },
            { text: '120', originalText: '١٢', start: 2.1, end: 2.7 },
        )
        const result = await combineDictation({ ar, en }, 'ar', audio, identify, async () => 'Blue Rose')
        expect(result.text).toBe('طلبت Blue Rose 120')
        expect(result.originalText).toBe('طلبت Blue Rose ١٢')
    })

    it('works in the other direction without a pause when word times reveal missing speech', async () => {
        const en = reading({ text: 'Welcome', start: 0, end: 1 }, { text: 'today', start: 2, end: 3 })
        const continuous = audio.slice().map((v) => v || 0.1)
        const result = await combineDictation(
            { ar: reading(), en },
            'ar',
            continuous,
            async (samples) => ((await identify(samples)) === 'ar' ? 'en' : 'ar'),
            async (lang) => (lang === 'ar' ? 'أحمد' : ''),
        )
        expect(result.text).toBe('Welcome أحمد today')
    })

    it.each([
        ['', 'going to الرياض next week'],
        ['London', 'going to next week'],
    ])('checks an omitted word with two acoustic edges before switching (%s)', async (english, expected) => {
        const en = reading(
            { text: 'going', start: 0.24, end: 0.76 },
            { text: 'to', start: 1.04, end: 1.08 },
            { text: 'next', start: 2.16, end: 2.2 },
            { text: 'week', start: 2.64, end: 2.76 },
        )
        const pcm = new Float32Array(48000).fill(0.1)
        for (const edge of [1.33, 1.95]) pcm.fill(0, edge * 16000 - 80, edge * 16000 + 80)
        const result = await combineDictation(
            { ar: reading(), en },
            'en',
            pcm,
            async (section) => (section.length < 0.75 * 16000 ? undefined : 'en'),
            async (lang) => (lang === 'en' ? english : 'الرياض'),
        )
        expect(result.text).toBe(expected)
    })

    it('keeps a single-language transcript intact when uncertain or a reread is empty', async () => {
        const decode = vi.fn().mockResolvedValue('')
        const result = await combineDictation({ ar, en }, 'ar', audio, async () => undefined, decode)
        expect(result.text).toBe(ar.text)
        expect(decode).not.toHaveBeenCalled()
        const empty = await combineDictation({ ar, en }, 'ar', audio, identify, decode)
        expect(empty.text).toBe(ar.text)
    })

    it('keeps numbers when the other model proposes a name for the same interval', async () => {
        const ar = reading({
            text: '3500',
            originalText: '350',
            start: 1.1,
            end: 1.9,
        })
        const result = await combineDictation({ ar, en }, 'ar', audio, identify, async () => 'Blue Rose')
        expect(result.text).toBe('3500')
        expect(result.originalText).toBe('350')
    })

    it('keeps a usable single reading when the other model is empty or timings are absent', async () => {
        const en = reading({ text: 'Available.' })
        const result = await combineDictation(
            { ar: reading(), en },
            'ar',
            audio,
            async () => undefined,
            vi.fn(),
        )
        expect(result.text).toBe('Available.')
    })

    it('checks the edges of a short word when its language is uncertain between pauses', async () => {
        const en = reading({ text: 'Name', start: 0.3, end: 0.7 }, { text: 'please', start: 2.3, end: 2.8 })
        const result = await combineDictation(
            { ar: reading(), en },
            'ar',
            audio,
            async (samples) =>
                samples.length === audio.length
                    ? 'en'
                    : samples[0] < 0 && samples.at(-1)! < 0
                      ? 'ar'
                      : undefined,
            async () => 'ورد',
        )
        expect(result.text).toBe('Name ورد please')
    })

    it('uses word boundaries to catch a phonetic spelling during continuous speech', async () => {
        const ar = reading(
            { text: 'طلبت', start: 0, end: 1 },
            { text: 'يوتيوب', start: 1, end: 2 },
            { text: 'اليوم', start: 2, end: 3 },
        )
        const continuous = audio.slice().map((v) => v || 0.1)
        const result = await combineDictation({ ar, en }, 'ar', continuous, identify, async () => 'YouTube')
        expect(result.text).toBe('طلبت YouTube اليوم')
    })

    it('separates two short names and their connector in one uninterrupted sentence', async () => {
        const ar = reading(
            { text: 'أريد', start: 0, end: 0.5 },
            { text: 'سوني', start: 0.5, end: 0.9 },
            { text: 'مع', start: 0.9, end: 1.2 },
            { text: 'بيكسل', start: 1.2, end: 1.6 },
            { text: 'الآن', start: 1.6, end: 2.1 },
        )
        const pcm = new Float32Array(33600).fill(0.1)
        pcm.fill(-0.1, 8000, 14400)
        pcm.fill(-0.2, 19200, 25600)
        const result = await combineDictation(
            { ar, en: reading({ text: 'Pixel', start: 1.2, end: 1.6 }) },
            'en',
            pcm,
            async (s) => (s.length <= 8000 && s[Math.floor(s.length / 2)] < 0 ? 'en' : 'ar'),
            async (_, s) => (s[0] < -0.15 ? 'Pixel' : 'Sony'),
        )
        expect(result.text).toBe('أريد Sony مع Pixel الآن')
    })

    it('keeps the opening verb when the English worker starts after the first name', async () => {
        const ar = reading(
            { text: 'طلبت', start: 0.28, end: 1.32 },
            { text: 'مع', start: 1.56, end: 1.72 },
            { text: 'اليوم', start: 3.6, end: 3.9 },
        )
        const en = reading(
            { text: 'iPhone', start: 1.84, end: 2.28 },
            { text: '15', start: 2.28, end: 2.56 },
            { text: 'Pro', start: 2.84, end: 2.96 },
        )
        const pcm = new Float32Array(64000).fill(0.1)
        for (const edge of [0.73, 1.56, 1.88, 3.4]) pcm.fill(0, edge * 16000 - 80, edge * 16000 + 80)
        const result = await combineDictation(
            { ar, en },
            'en',
            pcm,
            async (s) => {
                const middle = (s.byteOffset / 4 + s.length / 2) / 16000
                return middle < 0.7 || middle > 3.4 ? 'ar' : 'en'
            },
            async (_, s) => (s.byteOffset < 64000 ? 'Apple Watch' : 'iPhone 15 Pro'),
        )
        expect(result.text).toBe('طلبت Apple Watch مع iPhone 15 Pro اليوم')
    })

    it('finds a short omitted word from local energy dips without a pause', async () => {
        const ar = reading({ text: 'افتح', start: 0.1, end: 0.52 }, { text: 'الآن', start: 1.32, end: 1.68 })
        const pcm = new Float32Array(32000).fill(0.12)
        pcm.fill(-0.12, 12000, 18400)
        for (const edge of [12000, 18400]) pcm.fill(0.002, edge - 80, edge + 80)
        const result = await combineDictation(
            { ar, en: reading() },
            'ar',
            pcm,
            async (s) => (s[Math.floor(s.length / 2)] < 0 && s.length < 9000 ? 'en' : 'ar'),
            async (_, s) => (s.length >= 6100 && s.length <= 6700 ? 'Zoom' : ''),
        )
        expect(result.text).toBe('افتح Zoom الآن')
    })

    it('ignores silent gaps even if the decoder would supply a name', async () => {
        const ar = reading({ text: 'افتح', start: 0.05, end: 0.65 }, { text: 'الآن', start: 1.45, end: 1.9 })
        const pcm = new Float32Array(32000)
        pcm.fill(0.12, 0, 10400)
        pcm.fill(0.12, 23200)
        const decode = vi.fn().mockResolvedValue('Zoom')
        const result = await combineDictation({ ar, en: reading() }, 'ar', pcm, async () => undefined, decode)
        expect(result.text).toBe('افتح الآن')
        expect(decode).not.toHaveBeenCalled()
    })

    it.each([
        ['مع', 'مع', 'Apple Watch مع iPhone 15 Pro'],
        ['اليوم', 'اليوم', 'Apple Watch اليوم iPhone 15 Pro'],
        ['', 'وهم', 'Apple Watch iPhone 15 Pro'],
    ])('keeps an uncertain link only with supporting evidence (%s)', async (word, decoded, expected) => {
        const en = reading({ text: 'Apple', start: 0.1, end: 0.4 }, { text: 'Watch.', start: 0.4, end: 0.8 })
        const ar = word ? reading({ text: word, start: 1.12, end: 1.4 }) : reading()
        const pcm = new Float32Array(48000).fill(0.1)
        pcm.fill(-0.1, 17600, 23360)
        for (const edge of [17600, 23360]) pcm.fill(0.001, edge - 80, edge + 80)
        const result = await combineDictation(
            { ar, en },
            'en',
            pcm,
            async (s) => (s[Math.floor(s.length / 2)] < 0 ? undefined : 'en'),
            async (lang) => (lang === 'ar' ? decoded : 'iPhone 15 Pro'),
        )
        expect(result.text).toBe(expected)
    })

    it.each([
        ['iPhone 15 Pro', 'اشتريت iPhone 15 Pro أمس'],
        ['iPhone 50 Pro', 'اشتريت iPhone 15 أمس'],
        ['', 'اشتريت iPhone 15 أمس'],
    ])('extends a model name only if its number is unchanged (%s)', async (text, expected) => {
        const en = reading({ text: 'iPhone', start: 1.18, end: 1.47 }, { text: '15', start: 1.47, end: 1.81 })
        const result = await combineDictation({ ar, en }, 'ar', audio, identify, async () => text)
        expect(result.text).toBe(expected)
    })

    it('keeps multiple changes in order, including a name at the start and end', async () => {
        const ar = reading({ text: 'ثم', start: 1.25, end: 1.5 })
        const decode = vi.fn().mockResolvedValueOnce('Blue Rose').mockResolvedValueOnce('Apple Watch')
        const result = await combineDictation(
            { ar, en },
            'ar',
            audio,
            async (samples) =>
                samples.length < 32000 && samples[Math.floor(samples.length / 2)] > 0 ? 'en' : 'ar',
            decode,
        )
        expect(result.text).toBe('Blue Rose ثم Apple Watch')
    })

    it('uses timestamped words for a long second-language passage without shortening it', async () => {
        const longAudio = new Float32Array(16_000 * 10)
        longAudio.fill(0.1, 0, 14400)
        longAudio.fill(-0.1, 17600, 142400)
        longAudio.fill(0.1, 145600)
        const ar = reading({ text: 'أولا', start: 0, end: 0.8 }, { text: 'وأخيرا', start: 9.2, end: 9.8 })
        const en = reading(
            { text: 'The', start: 1.2, end: 1.5 },
            { text: 'shipment', start: 1.5, end: 2 },
            { text: 'arrives', start: 4, end: 5 },
            { text: 'tomorrow.', start: 8, end: 8.8 },
        )
        const result = await combineDictation(
            { ar, en },
            'ar',
            longAudio,
            async (samples) => (samples[3200] < 0 ? 'en' : 'ar'),
            vi.fn(),
        )
        expect(result.text).toBe('أولا The shipment arrives tomorrow. وأخيرا')
    })
    it.each(['twenty', 'عشرين', 'رقم الحساب', 'invoice ID'])(
        'does not erase the review cue %s',
        async (text) => {
            const ar = reading({ text, start: 1.1, end: 1.9 })
            const result = await combineDictation({ ar, en }, 'ar', audio, identify, async () => 'Blue Rose')
            expect(result.text).toBe(text)
        },
    )

    it('retains alternate number readings from the switched language', async () => {
        const en = reading({
            text: '120',
            originalText: '12',
            start: 1.25,
            end: 1.8,
        })
        const result = await combineDictation({ ar, en }, 'ar', audio, identify, async () => 'twelve')
        expect(result.text).toBe('اشتريت 120 أمس')
        expect(result.originalText).toBe('اشتريت 12 أمس')
    })

    it('recovers the return to the original language after the first worker stopped transcribing', async () => {
        const ar = reading({ text: 'اشتريت.', start: 0.1, end: 0.8 })
        const result = await combineDictation({ ar, en }, 'ar', audio, identify, async (lang) =>
            lang === 'en' ? 'Blue Rose' : 'أمس',
        )
        expect(result.text).toBe('اشتريت Blue Rose أمس')
    })

    it('removes an overlapping phonetic fragment only when the other worker confirms the name', async () => {
        const ar = reading(
            { text: 'قابلت', start: 0, end: 0.45 },
            { text: 'جان', start: 0.72, end: 0.9 },
            { text: 'أمس', start: 2.2, end: 2.8 },
        )
        const en = reading({ text: 'John', start: 0.75, end: 1.18 }, { text: 'Smith', start: 1.2, end: 1.76 })
        const result = await combineDictation({ ar, en }, 'ar', audio, identify, async () => 'John Smith')
        expect(result.text).toBe('قابلت John Smith أمس')
        const other = await combineDictation({ ar, en }, 'ar', audio, identify, async () => 'Smith')
        expect(other.text).toBe('قابلت جان Smith أمس')
    })

    it('keeps a detected English word when the overlapping phonetic reading spans a longer phrase', async () => {
        const ar = reading({ text: 'أفيلبل.', start: 0.48, end: 1.32 })
        const en = reading({ text: 'Available.', start: 0.56, end: 1.08 })
        const result = await combineDictation(
            { ar, en },
            'ar',
            new Float32Array(32000),
            async () => 'en',
            async () => '',
        )
        expect(result.text).toBe('Available.')
    })

    it.each([
        [undefined, 'الميس available.'],
        ['en', 'Almace, available.'],
    ] as const)('checks a short opening name without the following English onset (%s)', async (detected, expected) => {
        const ar = reading({ text: 'الميس', start: 0.64, end: 1 })
        const en = reading({ text: 'Almace,', start: 0.52, end: 0.92 }, { text: 'available.', start: 1.4, end: 2.08 })
        const result = await combineDictation(
            { ar, en },
            'ar',
            new Float32Array(48000).fill(0.1, 0, 2.08 * 16000),
            async (section) => (section.length <= 0.4 * 16000 ? detected : 'en'),
            async () => 'الميس',
        )
        expect(result.text).toBe(expected)
    })

    it('uses the preferred language for an ambiguous isolated word followed by clearly English speech', async () => {
        const ar = reading({ text: 'الميس', start: 0.4, end: 0.7 })
        const en = reading({ text: 'Almace.', start: 0.4, end: 0.7 })
        const result = await combineDictation(
            { ar, en },
            'ar',
            audio.subarray(0, 32000),
            async (samples) => (samples.length >= 32000 || samples[8000] < 0 ? 'en' : undefined),
            async (lang) => (lang === 'ar' ? 'الميس' : 'Available'),
        )
        expect(result.text).toBe('الميس Available')
    })
})

describe('bilingual PCM retention', () => {
    afterEach(() => vi.restoreAllMocks())

    it.each([
        ['speech starting immediately and lasting the full recording limit', 1, 1, false],
        ['form values longer than the former one-minute buffer', 90, 61, true],
        ['free dictation longer than the former three-minute buffer', 240, 181, false],
    ])('retains late audio for %s', async (_description, maxDuration, seconds, form) => {
        vi.spyOn(TinyAsrEngine.prototype, 'initialize').mockResolvedValue()
        vi.spyOn(TinyAsrEngine.prototype, 'loadModel').mockResolvedValue()
        vi.spyOn(TinyAsrEngine.prototype, 'start').mockResolvedValue()
        vi.spyOn(TinyAsrEngine.prototype, 'acceptAudio').mockResolvedValue()
        vi.spyOn(TinyAsrEngine.prototype, 'cancel').mockResolvedValue()
        vi.spyOn(TinyAsrEngine.prototype, 'dispose').mockResolvedValue()
        const engine = new BilingualEngine({} as never)
        engine.maxDuration = maxDuration
        if (form)
            engine.fields = [
                {
                    key: 'value',
                    label: 'Value',
                    type: 'text',
                    aliases: { ar: ['القيمة'], en: ['value'] },
                    units: [],
                    id: 'value',
                    path: 'value',
                },
            ]
        await engine.initialize({
            signal: new AbortController().signal,
            cache: false,
            onProgress: () => {},
            onPartial: () => {},
        })
        await engine.loadModel('en')
        await engine.start()
        const lateAudio = new Float32Array(16_000 * seconds).fill(0.25)
        await engine.acceptAudio(lateAudio)
        const pcm = engine as unknown as { audio?: Float32Array; length: number }

        // Only synthetic lead-in is added to the recording budget.
        const padding = 0.31 * 16_000
        expect(pcm.length).toBe(lateAudio.length + padding)
        expect(pcm.audio?.[pcm.length - 1]).toBe(0.25)
        expect(pcm.audio?.length).toBeLessThanOrEqual(maxDuration * 16_000 + padding)
        const retained = pcm.audio!
        await engine.cancel()
        expect(pcm.audio).toBeUndefined()
        expect(retained[lateAudio.length + padding - 1]).toBe(0)
    })
})
