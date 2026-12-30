import type { Language, Reading } from '../voice-to-form/bilingual'
import type { Word } from './TinyAsrRuntime'
import { TranscriptManager } from './TranscriptManager'
import { RATE, boundaries, connector, protectedWords, type TimedWord, type Span } from './dictationBoundaries'

type Detector = (samples: Float32Array) => Promise<Language | undefined>
type Decoder = (language: Language, samples: Float32Array) => Promise<string>
type Phrase = Span & { language: Language; recover: boolean; link: boolean }

function inSpan(word: Word, span: Span) {
    return word.start !== undefined && word.start >= span.start - 0.06 && word.start < span.end - 0.06
}

function sameNumbers(left: string, right: string) {
    const numbers = (value: string) => value.match(/\p{N}+(?:[.,٫٬]\p{N}+)*/gu)?.join(' ')
    const expected = numbers(left)
    return !!expected && expected === numbers(right)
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
    decode: Decoder,
) {
    const { cuts, links, omissions, voicedUntil } = boundaries(audio, words, primary, alternative)
    const result: Phrase[] = []
    if (cuts.length === 2 && words.length > 1) return result
    for (let i = 1; i < cuts.length; i++) {
        const start = cuts[i - 1]
        const end = cuts[i]
        const span = { start, end }
        const current = words.filter((word) => inSpan(word, span))
        const missing = !current.length
        const section = samples(audio, start, Math.min(start + 8, end))
        if (missing && !section.some((v) => Math.abs(v) >= 0.005)) continue
        let language = await detect(section)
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
                    word.end <= current[0].start - 0.45 ||
                    word.start >= current[0].end + 0.45,
            )
        ) {
            if (!language || words.length === 1) language = preferred
            // A span ending at the next word's timestamp can already contain
            // that word's onset. Check the short opening word on its own.
            else if (
                current[0] === words[0] &&
                alternative.words.length === 1 &&
                language === primary &&
                end - current[0].end >= 0.45 &&
                !protectedWords(current)
            ) {
                language = (await detect(samples(audio, current[0].start, current[0].end))) ?? preferred
            }
        }
        // If both word timings and the waveform suggest a missing word,
        // confirm that English still has no reading before trying Arabic.
        if (
            missing &&
            language === 'en' &&
            omissions.has(start) &&
            end - start >= 0.5 &&
            end - start <= 1.2
        ) {
            const core = await detect(samples(audio, start + 0.1, end - 0.1))
            if (core === 'ar' || (!core && !(await decode('en', section)))) language = 'ar'
        }
        if (!language && missing && end - start >= 0.5 && end - start <= 2.5) {
            // In a gap, try the core of the word and then a little more context.
            language = await detect(samples(audio, start + 0.1, end - 0.1))
            if (!language || language === primary)
                language = await detect(samples(audio, start - 0.1, end + 0.1))
        }
        if (
            !language &&
            primary === 'en' &&
            i === 1 &&
            current.length === 1 &&
            voicedUntil - words.at(-1)!.end > 1 &&
            alternative.words.some((w) => inSpan(w, span))
        ) {
            language = await detect(samples(audio, start + 0.15, end))
        }
        if (
            primary === 'ar' &&
            current.length === 1 &&
            (connector(current[0].text) ||
                (words.length === 1 &&
                    alternative.words.length === 1 &&
                    (alternative.words[0].end ?? 0) - current[0].end >= 0.65 &&
                    end < voicedUntil - 0.5))
        )
            language = primary
        const after = start >= words.at(-1)!.end
        // Keep a voiced but untranscribed ending separate, even when its
        // language matches the preceding name. Otherwise it is never read.
        const recover =
            missing &&
            after &&
            voicedUntil - start >= 0.65 &&
            end - start >= 0.65 &&
            !protectedWords([words.at(-1)!])
        const link =
            !language &&
            ((missing && (primary === 'en' || links.has(start))) ||
                (current.length === 1 && current[0].end > end + 0.5)) &&
            i > 1 &&
            end - start < 0.55 &&
            voicedUntil - end >= 0.65
        if (link) language = 'ar'
        if (!language && primary === 'ar' && missing && end - start >= 0.3 && end - start <= 0.75) {
            const idx = words.findIndex((word) => word.start >= end - 0.06)
            const before = words[idx - 1]
            const next = words[idx]
            if (
                before &&
                next &&
                before.end <= start &&
                next.start - before.end >= (connector(next.text) ? 0.55 : 0.68) &&
                !protectedWords([before, next])
            )
                language = 'en'
        }
        // Very short word endings can be tagged as a different language in
        // isolation. Keep the final word when the second worker heard nothing.
        if (
            language !== primary &&
            current.length === 1 &&
            current[0] === words.at(-1) &&
            !alternative.words.some((w) => inSpan(w, span)) &&
            words.length > 1
        )
            language = primary
        if (!language) continue
        const last = result.at(-1)
        // A short gap before a switch can contain the first part of the name.
        // Extend only through untranscribed audio confirmed in the same language.
        const gap = cuts[i - 2]
        if (
            language !== primary &&
            !last?.link &&
            last?.language === primary &&
            last.end === start &&
            start - gap <= 0.75 &&
            !words.some((w) => inSpan(w, { start: gap, end: start })) &&
            (await detect(samples(audio, gap, end))) === language
        ) {
            last.end = gap
            span.start = gap
        }
        if (!recover && !link && !last?.link && last?.language === language && last.end === start)
            last.end = end
        else result.push({ ...span, language, recover, link })
    }
    return result
}

// Allow a truncated product model to gain its suffix only when the
// number is unchanged. Never reinterpret an alternate numeric reading.
function canExtendNumber(words: readonly Word[]) {
    return (
        words.some((word) => /\d/u.test(word.text)) && words.every((word) => word.originalText === undefined)
    )
}

function selectPrimary(readings: Record<Language, Reading>, initial: Language, uncertain: boolean): Language {
    if (!readings[initial].text) return initial === 'ar' ? 'en' : 'ar'
    if (initial === 'ar' || !readings.ar.text) return initial
    const leading = readings.en.words
    const surrounding = readings.ar.words
    if (!leading.length || !surrounding.length) return initial
    // A name can dominate the language score even if the Arabic worker
    // recovered both the beginning and the end of the sentence.
    if (leading[0].start === undefined || surrounding[0].start === undefined) return initial
    const offset = leading[0].start - surrounding[0].start
    const tail = (surrounding.at(-1)?.end ?? 0) - (leading.at(-1)?.end ?? Infinity)
    const repeated = leading.some(
        (word, i) =>
            i > 0 &&
            sameStart(word.text, leading[i - 1].text) &&
            word.start !== undefined &&
            word.start === leading[i - 1].end,
    )
    // The English worker may see more words when two product names
    // surround an Arabic connector. Keep the complete Arabic frame.
    const linked = surrounding.length >= 3 && surrounding.slice(1, -1).some((word) => connector(word.text))
    const coversSentence =
        (surrounding.length > leading.length || (repeated && surrounding.length > 1) || linked) &&
        (offset >= (uncertain || linked ? 0.35 : 0.6) ||
            (uncertain && tail > 1 && surrounding.some((word) => connector(word.text)))) &&
        (surrounding.at(-1)?.end ?? 0) >= (leading.at(-1)?.start ?? Infinity)
    // On a tie the locale alone can discard the words joining two names.
    // Also recover a leading Arabic phrase missing from the English pass.
    const hasFrame =
        (uncertain &&
            linked &&
            surrounding.filter((word) => connector(word.text)).length >= 2 &&
            tail >= 0) ||
        (surrounding.length >= 2 && offset >= (uncertain ? 0.35 : 1) && tail >= -0.3)
    if ((coversSentence || hasFrame) && (!protectedWords(leading) || canExtendNumber(leading))) return 'ar'
    // A single English phonetic spelling may span two words. Anchor
    // on the shorter aligned Arabic word and check the remainder.
    if (
        leading.length === 1 &&
        surrounding.length === 1 &&
        Math.abs(offset) <= 0.2 &&
        leading[0].end !== undefined &&
        surrounding[0].end !== undefined &&
        tail <= -0.65 &&
        !protectedWords(leading)
    )
        return 'ar'
    return initial
}

export async function combineDictation(
    readings: Record<Language, Reading>,
    preferred: Language,
    audio: Float32Array,
    detect: Detector,
    decode: Decoder,
) {
    const detected = await detect(audio.subarray(0, RATE * 8))
    const initial = detected ?? preferred
    const primary = selectPrimary(readings, initial, !detected)
    const numericFallback =
        initial !== primary && protectedWords(readings[initial].words) ? readings[initial] : undefined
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
        return numericFallback ?? main

    const alternative = readings[other]
    const timeline = await phrases(audio, words, primary, preferred, alternative, detect, decode)
    if (!timeline.some((p) => p.language === other || p.recover || p.link)) return numericFallback ?? main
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
        if (
            (!span.link && language === primary && ((!switched && !span.recover) || replaced.length)) ||
            protectedWords(replaced)
        ) {
            output.push(...replaced)
            continue
        }
        const aligned = language === other ? alternative.words.filter((word) => inSpan(word, span)) : []
        const useAligned =
            end - start > 6 ||
            (protectedWords(aligned) && !canExtendNumber(aligned)) ||
            (language === preferred &&
                aligned.length === 1 &&
                replaced.length === 1 &&
                words.length === 1 &&
                alternative.words.length === 1)
        let text = useAligned ? '' : await decode(language, samples(audio, start, end))
        if (
            !useAligned &&
            !text &&
            !replaced.length &&
            language === 'en' &&
            end - start >= 0.31 &&
            end - start < 0.7
        ) {
            text = await decode(language, samples(audio, start + 0.06, end))
        }
        // A guessed link requires corroboration from the Arabic pass or a
        // recognizable connector. Do not insert unrelated phonetic guesses.
        if (span.link && !connector(text) && !aligned.some((word) => sameStart(text, word.text))) text = ''
        if (span.link && !replaced.length && words[index] && sameStart(text, words[index].text)) text = ''
        const keepAligned =
            useAligned ||
            (protectedWords(aligned) && !sameNumbers(TranscriptManager.wordsToText(aligned), text))
        const replacement: readonly Word[] = keepAligned ? aligned : text ? [{ text }] : []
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
    if (numericFallback && !sameNumbers(numericFallback.text, manager.finalText)) return numericFallback
    return { text: manager.finalText, originalText: manager.originalText }
}
