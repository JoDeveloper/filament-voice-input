import { afterEach, describe, expect, it, vi } from 'vitest'
import { BilingualEngine } from '../../resources/js/engines/BilingualEngine'
import { TinyAsrEngine } from '../../resources/js/engines/TinyAsrEngine'
import { TranscriptManager } from '../../resources/js/engines/TranscriptManager'
import { productReading } from '../../resources/js/voice-to-form/product-reading'
import { combineReadings } from '../../resources/js/voice-to-form/bilingual'
import { parseTranscript, type VoiceField } from '../../resources/js/voice-to-form/parser'
import { VoiceModelError, type ModelManager } from '../../resources/js/models/ModelManager'

function field(key: string, type: VoiceField['type'], ...ar: string[]): VoiceField {
    return { key, type, label: key, aliases: { ar, en: [key] }, units: [], id: key, path: key }
}
const fields = [
    field('name', 'text', 'اسم المنتج', 'الاسم'),
    field('price', 'decimal', 'السعر', 'بسعر'),
    field('quantity', 'integer', 'الكمية'),
    field('notes', 'text', 'ملاحظات'),
]
function reading(...parts: [string, number, number, string?][]) {
    const words = parts.map(([text, start, end, originalText]) => ({ text, start, end, originalText }))
    return { words, text: TranscriptManager.wordsToText(words) }
}

describe('Voice to Form bilingual timeline', () => {
    it('fills an English name omitted by the Arabic model without changing numbers or notes', async () => {
        const ar = reading(
            ['اسم', 0, 0.3],
            ['المنتج', 0.3, 0.8],
            ['بسعر', 2.2, 2.6],
            ['3500،', 2.6, 3.5],
            ['والكمية', 3.7, 4],
            ['1', 4, 4.3],
            ['وملاحظات', 4.4, 5],
            ['جديد', 5, 5.5],
        )
        const en = reading(['Ism', 0, 0.3], ['Pro', 1.6, 2], ['Bisar', 2.2, 2.6])
        const decode = vi.fn().mockResolvedValueOnce('iPhone 15 Pro')
        const result = await combineReadings({ ar, en }, fields, 'en', 6, decode)
        expect(decode).toHaveBeenCalledTimes(2)
        expect(decode).toHaveBeenCalledWith({ start: 0.8, end: 2.2, language: 'ar', empty: true })
        expect(parseTranscript(result.text, fields)).toEqual({
            matches: [
                { key: 'name', value: 'iPhone 15 Pro' },
                { key: 'price', value: '3500' },
                { key: 'quantity', value: '1' },
                { key: 'notes', value: 'جديد' },
            ],
            issues: [],
        })
    })

    it('combines labels across languages and keeps the original numeric review evidence', async () => {
        const ar = reading(
            ['الاسم', 0, 0.4],
            ['ورد', 0.6, 0.9],
            ['السعر', 1, 1.5],
            ['20', 1.6, 2, '٢١'],
            ['كوانتيتي', 2.2, 2.6],
        )
        const en = reading(['Alism', 0, 0.7], ['quantity', 2.2, 2.6], ['three', 2.7, 3.1])
        const result = await combineReadings({ ar, en }, fields, 'ar', 3.3, async () => undefined)
        expect(result.text).toBe('الاسم ورد السعر 20 quantity three')
        expect(result.originalText).toBe('الاسم ورد السعر ٢١ quantity three')
    })

    it('uses Arabic values within English labels and ignores overlapping false labels', async () => {
        const ar = reading(['الكمية', 0, 0.4])
        const en = reading(['Name', 0, 0.35], ['ward', 0.45, 0.85], ['price', 1, 1.4], ['20', 1.5, 2])
        const result = await combineReadings({ ar, en }, fields, 'ar', 2.1, async () => 'ورد')
        expect(result.text).toBe('Name ورد price 20')
    })

    it('recovers an explicit language switch after a number without guessing or overriding fields', async () => {
        const ar = reading(['السعر', 0, 0.45], ['20.', 0.5, 1])
        for (const extra of [
            'quantity three',
            'price five',
            'unrelated words',
            'quantity',
            'new quantity three',
        ]) {
            const result = await combineReadings({ ar, en: reading() }, fields, 'ar', 3, async () => extra)
            expect(result.text).toBe(extra === 'quantity three' ? 'السعر 20. quantity three' : 'السعر 20.')
        }
    })

    it('preserves the selected reading if timing or labels are missing', async () => {
        const en = { text: 'Name Rose', words: [{ text: 'Name' }, { text: 'Rose' }] }
        const decode = vi.fn()
        const result = await combineReadings({ en, ar: reading() }, fields, 'en', 2, decode)
        expect(result.text).toEqual(en.text)
        expect(decode).not.toHaveBeenCalled()
    })

    it('keeps ambiguous fields and long phrases out of the second pass', async () => {
        const ar = reading(['الاسم', 0, 0.4], ['ورد', 0.6, 1], ['ملاحظات', 1.4, 2], ['جديد', 2.1, 3])
        const decode = vi.fn()
        const result = await combineReadings(
            { ar, en: reading() },
            [...fields, field('alias', 'text', 'الاسم')],
            'ar',
            16,
            decode,
        )
        expect(result.text).toEqual(ar.text)
        expect(decode).not.toHaveBeenCalled()
    })
})

describe('Voice to Form short value recovery', () => {
    it.each(['', 'Sony, I see'])('checks the other boundary of a short omitted value (%s)', async (first) => {
        const engine = new BilingualEngine({} as ModelManager)
        const controller = new AbortController()
        engine.fields = [
            field('name', 'text', 'المنتج اسمه'),
            field('price', 'decimal', 'السعر'),
            field('quantity', 'integer', 'الكمية'),
            field('notes', 'text', 'ملاحظات'),
        ]
        await engine.initialize({
            signal: controller.signal,
            cache: false,
            onProgress: vi.fn(),
            onPartial: vi.fn(),
        })
        const ar = engine['engines'].ar
        const en = engine['engines'].en
        vi.spyOn(ar, 'stopWithWords').mockResolvedValue({
            text: 'المنتج اسمه السعر 20 الكمية 3 ملاحظات نص',
            words: reading(
                ['المنتج', 0.3, 0.5],
                ['اسمه', 0.5, 0.8],
                ['السعر', 1.5, 1.8],
                ['20', 1.8, 2, '٢٠'],
                ['الكمية', 2.2, 2.5],
                ['3', 2.5, 2.8, '٣'],
                ['ملاحظات', 3, 3.3],
                ['نص', 3.3, 3.5],
            ).words,
        })
        vi.spyOn(en, 'stopWithWords').mockResolvedValue({ text: '', words: [] })
        vi.spyOn(en, 'detect').mockResolvedValue(undefined)
        const decode = vi.spyOn(en, 'decodeSection').mockResolvedValueOnce(first).mockResolvedValueOnce('Sony')
        vi.spyOn(ar, 'decodeSection').mockResolvedValue('')
        const audio = new Float32Array(4 * 16_000)
        for (const [start, end] of [
            [0.3, 0.8],
            [1.02, 1.34],
            [1.5, 2],
            [2.2, 2.8],
        ])
            audio.fill(0.1, start * 16_000, end * 16_000)
        engine['audio'] = audio
        engine['length'] = audio.length

        const result = await engine.stop()

        expect(decode).toHaveBeenCalledTimes(2)
        expect(decode.mock.calls[0][0].length).toBeGreaterThan(16_000 * 0.25)
        expect(parseTranscript(result.text, engine.fields).matches).toEqual([
            { key: 'name', value: 'Sony' },
            { key: 'price', value: '20' },
            { key: 'quantity', value: '3' },
            { key: 'notes', value: 'نص' },
        ])
        expect(result.originalText).toContain('٢٠')
        await engine.dispose()
    })
})

describe('shared microphone lifecycle', () => {
    afterEach(() => vi.restoreAllMocks())

    async function setup() {
        const engine = new BilingualEngine({} as ModelManager)
        const controller = new AbortController()
        engine.fields = fields
        await engine.initialize({
            signal: controller.signal,
            cache: false,
            onProgress: vi.fn(),
            onPartial: vi.fn(),
        })
        vi.spyOn(TinyAsrEngine.prototype, 'start').mockResolvedValue()
        vi.spyOn(TinyAsrEngine.prototype, 'acceptAudio').mockResolvedValue()
        return { engine, controller }
    }

    it('keeps a working single-language installation available', async () => {
        const { engine } = await setup()
        vi.spyOn(TinyAsrEngine.prototype, 'loadModel').mockImplementation(async (lang) => {
            if (lang === 'en') throw new VoiceModelError('missingAsset', 'Missing English model')
        })
        await engine.loadModel('en')
        expect(engine.recordingLanguages).toEqual(['ar'])
        await engine.start()
        await engine.acceptAudio(new Float32Array(400))
        expect(TinyAsrEngine.prototype.acceptAudio).toHaveBeenCalledTimes(1)
        await engine.cancel()
    })

    it('surfaces a failed asset integrity check even if the other language loaded', async () => {
        const { engine } = await setup()
        vi.spyOn(TinyAsrEngine.prototype, 'loadModel').mockImplementation(async (lang) => {
            if (lang === 'en') throw new VoiceModelError('integrity', 'Unexpected digest')
        })
        await expect(engine.loadModel('ar')).rejects.toThrow('Unexpected digest')
    })

    it('normalizes only the initial silence and keeps both workers aligned across restarts', async () => {
        const { engine } = await setup()
        engine.fields = []
        vi.spyOn(TinyAsrEngine.prototype, 'loadModel').mockResolvedValue()
        await engine.loadModel('en')
        const send = vi.mocked(TinyAsrEngine.prototype.acceptAudio)
        for (const delay of [0, 700, 4960, 16_000]) {
            await engine.start()
            send.mockClear()
            await engine.acceptAudio(new Float32Array(delay))
            expect(send).not.toHaveBeenCalled()
            await engine.acceptAudio(new Float32Array([0.001, 0.2]))
            await engine.acceptAudio(new Float32Array(8_000))
            const expected = 4960 + 1 + 8_000
            expect(engine['length']).toBe(expected)
            for (const worker of [0, 1]) {
                const received = send.mock.calls
                    .filter((_, i) => i % 2 === worker)
                    .flatMap(([frame]) => Array.from(frame))
                expect(received).toHaveLength(expected)
                expect(received[4959]).toBeCloseTo(0.001, 5)
                expect(received[expected - 8_001]).toBeCloseTo(0.2)
                expect(received).toEqual(Array.from(engine['audio']!.subarray(0, expected)))
            }
            await engine.cancel()
        }
    })

    it('shares a single frame with both engines and clears working audio on cancellation', async () => {
        const { engine, controller } = await setup()
        vi.spyOn(TinyAsrEngine.prototype, 'loadModel').mockResolvedValue()
        await engine.loadModel('ar')
        await engine.start()
        const frame = new Float32Array([0.5, 0.6])
        await engine.acceptAudio(frame)
        const stored = engine['audio']!
        expect(stored[4960]).toBe(0.5)
        expect(TinyAsrEngine.prototype.acceptAudio).toHaveBeenCalledTimes(4)
        controller.abort()
        await engine.cancel()
        expect(stored[4960]).toBe(0)
        expect(frame[0]).toBe(0.5)
        expect(engine['audio']).toBeUndefined()
    })
})

describe('bilingual products without spoken labels', () => {
    const en = reading(['Rose,', 0.3, 0.7], ['23.', 0.85, 1.75])
    const audio = new Float32Array(2 * 16000).fill(0.1)
    const paused = audio.slice().fill(0, 18400, 22400)
    const detect = async () => 'en' as const

    it.each([
        ['Twenty', 'Three', 'Rose, 20 3'],
        ['Twenty', 'Five', undefined],
    ])('checks both decodes before splitting a token into %s and %s', async (left, right, expected) => {
        const decode = vi.fn().mockResolvedValueOnce(left).mockResolvedValueOnce(right)
        const result = await productReading({ en, ar: reading() }, fields, 'en', paused, { detect, decode })
        expect(result?.text).toBe(expected)
        expect(decode).toHaveBeenCalledTimes(2)
    })

    it('leaves one continuous number intact', async () => {
        const decode = vi.fn()
        const result = await productReading({ en, ar: reading() }, fields, 'en', audio, { detect, decode })
        expect(result).toBeUndefined()
        expect(decode).not.toHaveBeenCalled()
    })

    it('defers a short unmatched word to normal bilingual dictation on Stop', async () => {
        const ar = reading(['المايس', 0.31, 0.83])
        const en = reading(['Almace.', 0.31, 0.83])
        const decoder = { detect, decode: vi.fn() }
        expect(await productReading({ en, ar }, fields, 'ar', audio, decoder)).toBeUndefined()
        expect(await productReading({ en, ar }, fields, 'ar', audio, decoder, true)).toBeUndefined()
    })

    it('keeps disagreement between complete readings available for review', async () => {
        const en = reading(['Rose', 0.1, 0.6], ['20', 0.7, 1], ['3', 1.2, 1.4])
        const ar = reading(['ورد', 0.1, 0.6], ['25', 0.7, 1], ['3', 1.2, 1.4])
        expect(await productReading({ en, ar }, fields, 'ar', audio, { detect, decode: vi.fn() })).toEqual({
            text: en.text,
            originalText: ar.text,
        })
    })

    it('recovers an omitted English name using only speech before the Arabic numbers', async () => {
        const en = reading(['Blue', 0.1, 0.4], ['Rose', 0.41, 0.9], ['Aishrian', 1, 1.5])
        const ar = reading(['20،', 1.12, 1.48], ['3.', 1.7, 1.9])
        const result = await productReading({ en, ar }, fields, 'ar', audio, { detect, decode: vi.fn() })
        expect(result?.text).toBe('Blue Rose 20، 3.')
    })
})
