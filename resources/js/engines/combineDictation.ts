import { requiresNumericReview } from '../languages/TextProcessor'
import type { Language, Reading } from '../voice-to-form/bilingual'
import type { Word } from './TinyAsrRuntime'
import { TranscriptManager } from './TranscriptManager'

const RATE = 16_000
const FRAME = RATE / 100
type Span = { start: number; end: number }
type TimedWord = Word & Span

/** Prefer the middle of a pause. If speech runs together, use the gaps in
 * the primary decoder's word times, including a missed first or last word. */
function boundaries(audio: Float32Array, words: readonly TimedWord[]) {
    const duration = audio.length / RATE
    const cuts = [0]
    let last = 0
    for (let i = 0; i + FRAME <= audio.length; i += FRAME) {
        let energy = 0
        for (let j = i; j < i + FRAME; j++) energy += audio[j] ** 2
        if (energy < FRAME * 0.005 ** 2) continue
        const midpoint = (last + i) / (2 * RATE)
        if (last && i - last >= FRAME * 8 && midpoint - cuts.at(-1)! >= 0.36 && duration - midpoint >= 0.36)
            cuts.push(midpoint)
        last = i + FRAME
    }
    cuts.push(duration)
    function insert(time: number) {
        if (time > 0 && time < duration && !cuts.some((c) => Math.abs(time - c) < 0.42)) cuts.push(time)
    }
    let end = 0
    for (const word of words) {
        if (word.start - end >= 0.72) {
            if (end) insert(end + 0.1)
            insert(word.start - 0.1)
        }
        end = word.end
    }
    if (last / RATE - end >= 0.48) insert(end + 0.1)
    // Sustained speech may contain no pauses. Use actual word onsets to
    // split longer passages without chopping through a word or a spoken ID.
    for (const [index, word] of words.entries()) {
        if (word.start < 0.6 || word.start >= duration - 0.6) continue
        const previous = words[index - 1]
        const afterWord =
            previous &&
            word.start - previous.end > 0.2 &&
            cuts.some((c) => Math.abs(c - previous.start) < 0.06)
        if (afterWord && word.start - previous.start >= 0.68) insert(word.start - 0.1)
        else if (!cuts.some((c) => Math.abs(c - word.start) < 0.8)) insert(word.start)
    }
    return cuts.sort((a, b) => a - b)
}

type Detector = (samples: Float32Array) => Promise<Language | undefined>
type Decoder = (language: Language, samples: Float32Array) => Promise<string>
type Phrase = Span & { language: Language }

function protectedWords(words: readonly Word[]) {
    if (!words.length) return false
    const text = TranscriptManager.wordsToText(words)
    return (
        words.some((w) => w.originalText !== undefined) ||
        requiresNumericReview(text, text, 'ar') ||
        requiresNumericReview(text, text, 'en')
    )
}

function inSpan(word: Word, span: Span) {
    return word.start !== undefined && word.start >= span.start - 0.06 && word.start < span.end - 0.06
}

function sameStart(text: string, word: string) {
    const first = (value: string) => value.match(/[\p{L}\p{N}]+/u)?.[0].toLowerCase()
    return !!first(word) && first(text) === first(word)
}

function samples(audio: Float32Array, start: number, end: number) {
    return audio.subarray(Math.max(0, Math.round(start * RATE)), Math.round(end * RATE))
}

async function phrases(
    audio: Float32Array,
    words: readonly TimedWord[],
    primary: Language,
    preferred: Language,
    alternative: Reading,
    detect: Detector,
) {
    const cuts = boundaries(audio, words)
    const result: Phrase[] = []
    if (cuts.length === 2 && words.length > 1) return result
    for (let i = 1; i < cuts.length; i++) {
        const start = cuts[i - 1]
        const end = cuts[i]
        const span = { start, end }
        const current = words.filter((word) => inSpan(word, span))
        const missing = !current.length
        let language = await detect(samples(audio, start, Math.min(start + 8, end)))
        // A single isolated word is too short for reliable language ID. When
        // both workers agree the entire sound was short, let the locale break the tie.
        if (
            preferred !== primary &&
            current.length === 1 &&
            alternative.words.some(
                (word) =>
                    inSpan(word, span) &&
                    word.end !== undefined &&
                    word.start! < current[0].end &&
                    word.end > current[0].start &&
                    Math.max(word.end, current[0].end) - Math.min(word.start!, current[0].start) <= 0.65,
            ) &&
            words.every(
                (word) =>
                    word === current[0] ||
                    word.end <= current[0].start - 0.5 ||
                    word.start >= current[0].end + 0.5,
            )
        ) {
            language = preferred
        }
        if (!language && end - start >= 0.5 && end - start <= 2.5) {
            // In a gap, try the core of the word and then a little more context.
            // For an ambiguous name heard by both models, prefer the field locale.
            if (missing) {
                language = await detect(samples(audio, start + 0.1, end - 0.1))
                if (!language || language === primary)
                    language = await detect(samples(audio, start - 0.1, end + 0.1))
            }
        }
        if (!language) continue
        const last = result.at(-1)
        // A short gap before a switch can contain the first part of the name.
        // Extend only through untranscribed audio confirmed in the same language.
        const gap = cuts[i - 2]
        if (
            language !== primary &&
            last?.language === primary &&
            last.end === start &&
            start - gap <= 0.75 &&
            !words.some((w) => inSpan(w, { start: gap, end: start })) &&
            (await detect(samples(audio, gap, end))) === language
        ) {
            last.end = gap
            span.start = gap
        }
        if (last?.language === language && last.end === start) last.end = end
        else result.push({ ...span, language })
    }
    return result
}

export async function combineDictation(
    readings: Record<Language, Reading>,
    preferred: Language,
    audio: Float32Array,
    detect: Detector,
    decode: Decoder,
) {
    const detected = (await detect(audio.subarray(0, RATE * 8))) ?? preferred
    const primary = readings[detected].text ? detected : detected === 'ar' ? 'en' : 'ar'
    const other = primary === 'ar' ? 'en' : 'ar'
    const main = readings[primary]
    const words = main.words
    if (
        !words.length ||
        !words.every(
            (word): word is TimedWord =>
                word.start !== undefined &&
                word.end !== undefined &&
                word.end >= word.start &&
                word.start >= 0,
        )
    )
        return main

    const alternative = readings[other]
    const timeline = await phrases(audio, words, primary, preferred, alternative, detect)
    if (!timeline.some((p) => p.language === other)) return main
    const output: Word[] = []
    let index = 0
    let switched = false
    for (const span of timeline) {
        const { start, end, language } = span
        while (index < words.length && words[index].start < start - 0.06) output.push(words[index++])
        const first = index
        while (index < words.length && words[index].start < end - 0.06) index++
        const replaced = words.slice(first, index)
        // Never erase an amount, identifier cue or alternate numeric reading.
        // Keep the main worker's words unless it missed the return to its language.
        if ((language === primary && (!switched || replaced.length)) || protectedWords(replaced)) {
            output.push(...replaced)
            continue
        }
        const aligned = language === other ? alternative.words.filter((word) => inSpan(word, span)) : []
        const useAligned =
            end - start > 6 ||
            protectedWords(aligned) ||
            (language === preferred &&
                aligned.length === 1 &&
                replaced.length === 1 &&
                words.length === 1 &&
                alternative.words.length === 1)
        const text = useAligned ? '' : await decode(language, samples(audio, start, end))
        const replacement: readonly Word[] = useAligned ? aligned : text ? [{ text }] : []
        if (!replacement.length) {
            output.push(...replaced)
            continue
        }
        switched = language === other
        // A late boundary may split a name in two. Discard a phonetic fragment
        // only when its timing overlaps the same word in the second reading.
        const last = output.at(-1)
        if (
            language === other &&
            last &&
            last.start !== undefined &&
            last.end !== undefined &&
            last.end <= start &&
            start - last.end < 0.3 &&
            !protectedWords([last]) &&
            alternative.words.some(
                (word) =>
                    word.start !== undefined &&
                    word.end !== undefined &&
                    word.start < last.end! &&
                    word.end > start &&
                    sameStart(replacement[0].text, word.text),
            )
        ) {
            output.pop()
        }
        const previous = output.at(-1)
        if (previous && first === words.length)
            output[output.length - 1] = {
                ...previous,
                text: previous.text.replace(/[.،,…]+$/u, ''),
            }
        output.push(...replacement)
    }
    output.push(...words.slice(index))
    const manager = new TranscriptManager()
    manager.apply({ type: 'commit', words: output })
    return { text: manager.finalText, originalText: manager.originalText }
}
