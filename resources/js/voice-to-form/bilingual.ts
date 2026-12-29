import { TranscriptManager } from '../engines/TranscriptManager'
import type { Word } from '../engines/TinyAsrRuntime'
import { fieldLabels, parseTranscript, type VoiceField } from './parser'

export type Language = 'ar' | 'en'
export type Reading = { words: readonly Word[]; text: string; originalText?: string }
type Marker = {
    language: Language
    first: number
    last: number
    start: number
    end: number
    field?: VoiceField
}
type Section = { start: number; end: number; language: Language; empty: boolean }

function markers(reading: Reading, language: Language, fields: VoiceField[]): Marker[] {
    const { words, text } = reading
    let offset = 0
    const ends = words.map((word) => {
        offset = text.indexOf(word.text, offset) + word.text.length
        return offset
    })
    const result: Marker[] = []
    for (const label of fieldLabels(text, fields)) {
        const first = ends.findIndex((end) => end > label.start)
        const last = ends.findIndex((end) => end >= label.end)
        const start = words[first]?.start
        const end = words[last]?.end
        if (start === undefined || end === undefined || !(end > start && start >= 0)) continue
        result.push({ language, first, last, start, end, field: label.field })
    }
    return result
}

/** Align labels by microphone time. Each decoder's other-language phonetics stay out of the draft. */
export async function combineReadings(
    readings: Record<Language, Reading>,
    fields: VoiceField[],
    preferred: Language,
    duration: number,
    transcribe: (section: Section) => Promise<string | undefined>,
) {
    const ar = markers(readings.ar, 'ar', fields)
    const en = markers(readings.en, 'en', fields)
    const primary = ar.length === en.length ? preferred : ar.length > en.length ? 'ar' : 'en'
    const other = primary === 'ar' ? 'en' : 'ar'
    const [main, secondary] = primary === 'ar' ? [ar, en] : [en, ar]
    if (!main.length) return readings[primary].text ? readings[primary] : readings[other]

    // Never let a second interpretation of the same spoken label overwrite the primary one.
    const timeline = main
        .concat(secondary.filter((label) => !main.some((m) => m.end > label.start && label.end > m.start)))
        .sort((a, b) => a.start - b.start)
    const first = timeline[0]
    const combined = readings[first.language].words.slice(0, first.first)
    let attempts = 0
    for (const [i, label] of timeline.entries()) {
        const next = timeline[i + 1]
        const { language, field, end } = label
        const { words } = readings[language]
        combined.push(...words.slice(label.first, label.last + 1))
        const until = next?.start ?? duration
        const values =
            next && next.language === language
                ? words.slice(label.last + 1, next.first)
                : words
                      .slice(label.last + 1)
                      .filter((w) => !next || (w.start !== undefined && w.start < until - 0.06))

        // Only re-read short text values. Keep numbers, units and numeric review evidence intact.
        if (
            field?.type === 'text' &&
            until - end >= 0.3 &&
            until - end <= 12 &&
            attempts++ < 12 &&
            !values.some((word) => word.originalText !== undefined)
        ) {
            const replacement = await transcribe({ start: end, end: until, language, empty: !values.length })
            const valid = replacement && !fieldLabels(replacement, fields).length
            if (!values.length || valid) {
                const last = combined.length - 1
                combined[last] = { ...combined[last], text: combined[last].text.replace(/[.؟!]+$/u, '') }
            }
            if (valid) {
                combined.push({ text: replacement })
                continue
            }
        }
        combined.push(...values)

        // A switch after the last number can be missed by both streaming decoders.
        // Only add an explicit, valid new field. Never reinterpret the number itself.
        const tail = values.at(-1)?.end
        if (
            !next &&
            field &&
            field.type !== 'text' &&
            tail !== undefined &&
            duration - tail >= 0.7 &&
            duration - tail <= 12 &&
            attempts < 12
        ) {
            const extra = await transcribe({ start: tail, end: duration, language, empty: false })
            if (!extra) continue
            const labels = fieldLabels(extra, fields)
            if (
                labels.length !== 1 ||
                labels[0].start !== 0 ||
                !labels[0].field ||
                timeline.some((m) => m.field === labels[0].field)
            )
                continue
            if (parseTranscript(extra, fields).matches.length === 1) combined.push({ text: extra })
        }
    }
    const manager = new TranscriptManager()
    manager.apply({ type: 'commit', words: combined })
    return { text: manager.finalText, originalText: manager.originalText }
}
