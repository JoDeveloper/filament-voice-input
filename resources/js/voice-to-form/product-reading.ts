import type { SpeechDecoder } from '../engines/BilingualPreview'
import { RATE } from '../engines/dictationBoundaries'
import { TranscriptManager } from '../engines/TranscriptManager'
import type { Language, Reading } from './bilingual'
import { parseNumber } from './numbers'
import { productFields, productValues, type VoiceField } from './parser'

// A streaming decoder can merge two distinctly spoken values into one token.
// Look only inside that token, and require speech on both sides of one clear pause.
function numberPause(audio: Float32Array, start: number, end: number) {
    const frame = RATE / 100
    let last = 0
    let cut = 0
    for (let i = 0; i + frame <= audio.length; i += frame) {
        let energy = 0
        for (let j = i; j < i + frame; j++) energy += audio[j] ** 2
        if (energy < frame * 0.005 ** 2) continue
        const midpoint = (last + i) / 2
        if (last && i - last >= frame * 16 && midpoint > start && midpoint < end) {
            if (cut) return
            cut = midpoint
        }
        last = i + frame
    }
    return cut
}

async function separateNumbers(
    reading: Reading,
    lang: Language,
    audio: Float32Array,
    decoder: SpeechDecoder,
) {
    const last = reading.words.at(-1)
    const previous = reading.words.at(-2)
    if (
        !last ||
        !previous ||
        last.start === undefined ||
        last.end === undefined ||
        previous.end === undefined ||
        last.end - last.start < 0.4 ||
        last.end - last.start > 4 ||
        !/^\p{N}{2,10}[.!?؟]?$/u.test(last.text) ||
        !/\p{L}/u.test(previous.text) ||
        last.join
    )
        return

    const from = Math.round(Math.max(0, previous.end, last.start - 0.23) * RATE)
    const segment = audio.subarray(from, Math.round((last.end + 0.35) * RATE))
    const cut = numberPause(segment, last.start * RATE - from, last.end * RATE - from)
    if (!cut) return
    const left = await decoder.decode(lang, segment.subarray(0, cut))
    const price = parseNumber(left, 'integer')
    if (price === null) return
    const right = await decoder.decode(lang, segment.subarray(cut))
    const quantity = parseNumber(right, 'integer')
    if (quantity === null) return

    // “Twelve, three” can become 123 and “twenty, three” can become 23.
    // Never infer either number from the combined digits alone.
    const joined = parseNumber(last.text.replace(/[.!?؟]$/u, ''), 'integer')
    if (
        joined === null ||
        (price + quantity !== joined && parseNumber(left + ' ' + right, 'integer') !== joined)
    )
        return
    return TranscriptManager.wordsToText([...reading.words.slice(0, -1), { text: price }, { text: quantity }])
}

/** Keep a complete product reading intact across preview and Stop, regardless of the UI language. */
export async function productReading(
    readings: Record<Language, Reading>,
    fields: VoiceField[],
    preferred: Language,
    audio: Float32Array,
    decoder: SpeechDecoder,
    preview = false,
) {
    const product = productFields(fields)
    if (!product) return
    const other = preferred === 'ar' ? 'en' : 'ar'
    const first = productValues(readings[preferred].text, product)
    const second = productValues(readings[other].text, product)
    if (first && second) {
        const lang = (await decoder.detect(audio.subarray(0, RATE * 8))) ?? preferred
        const primary = readings[lang]
        if (first.price !== second.price || first.quantity !== second.quantity)
            return {
                text: primary.text,
                originalText: primary.originalText ?? readings[lang === 'ar' ? 'en' : 'ar'].text,
            }
        return primary
    }
    if (first || second) return readings[first ? preferred : other]

    for (const lang of [preferred, other] as const) {
        const reading = readings[lang]
        if (reading.originalText !== undefined || reading.words.some((w) => w.originalText !== undefined))
            continue
        // A foreign name can be omitted entirely. Only take words from the
        // other language that finished before the first number was spoken.
        const start = reading.words[0]?.start
        if (start && start > 0.55 && start < 8 && /^\p{N}/u.test(reading.text)) {
            const alternate = lang === 'en' ? 'ar' : 'en'
            const words = readings[alternate].words.filter((w) => w.end !== undefined && w.end <= start)
            const end = words.at(-1)?.end
            const text = TranscriptManager.wordsToText([...words, ...reading.words])
            if (
                end &&
                !words.some((w) => w.originalText !== undefined) &&
                productValues(text, product) &&
                (await decoder.detect(audio.subarray(0, Math.round(Math.min(end + 0.16, start) * RATE)))) ===
                    alternate
            )
                return { text }
        }
        const text = await separateNumbers(reading, lang, audio, decoder)
        if (text && productValues(text, product)) return { text }
    }

    // Let normal dictation resolve unmatched speech on Stop. During preview
    // its multiple section decodes would delay incoming microphone frames.
    if (!preview || !/\p{N}/u.test(readings.ar.text + readings.en.text)) return
    const lang = (await decoder.detect(audio.subarray(0, RATE * 8))) ?? preferred
    return readings[lang].text ? readings[lang] : readings[lang === 'ar' ? 'en' : 'ar']
}
