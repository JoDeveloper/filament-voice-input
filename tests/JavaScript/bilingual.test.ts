import { afterEach, describe, expect, it, vi } from 'vitest'
import { BilingualEngine } from '../../resources/js/engines/BilingualEngine'
import { TinyAsrEngine } from '../../resources/js/engines/TinyAsrEngine'
import { TranscriptManager } from '../../resources/js/engines/TranscriptManager'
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

    it('shares a single frame with both engines and clears working audio on cancellation', async () => {
        const { engine, controller } = await setup()
        vi.spyOn(TinyAsrEngine.prototype, 'loadModel').mockResolvedValue()
        await engine.loadModel('ar')
        await engine.start()
        const frame = new Float32Array([0.5, 0.6])
        await engine.acceptAudio(frame)
        const stored = engine['audio']!
        expect(stored[0]).toBe(0.5)
        expect(TinyAsrEngine.prototype.acceptAudio).toHaveBeenCalledTimes(2)
        controller.abort()
        await engine.cancel()
        expect(stored[0]).toBe(0)
        expect(frame[0]).toBe(0.5)
        expect(engine['audio']).toBeUndefined()
    })
})
