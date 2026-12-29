import { requiresNumericReview } from '../languages/TextProcessor'
import type { Language, Reading } from '../voice-to-form/bilingual'
import type { Word } from './TinyAsrRuntime'
import { TranscriptManager } from './TranscriptManager'

export const RATE = 16_000
const FRAME = RATE / 100
export type Span = { start: number; end: number }
export type TimedWord = Word & Span

/** Locate brief dips between sounds. Only use them near a word boundary
 * suggested by the recognizer, never as a standalone reason to switch. */
function quietEdges(audio: Float32Array) {
    const block = FRAME / 2
    const edges: number[] = []
    let best = Infinity
    for (let i = 0; i + block <= audio.length; i += block / 2) {
        let energy = 0
        for (let j = i; j < i + block; j++) energy += audio[j] ** 2
        if (energy > block * 0.005 ** 2) {
            best = Infinity
            continue
        }
        if (energy >= best) continue
        if (best < Infinity) edges.pop()
        best = energy
        edges.push((i + block / 2) / RATE)
    }
    return (target: number, range: number) => {
        let nearest: number | undefined
        for (const edge of edges) {
            if (edge > target + range) break
            if (Math.abs(edge - target) < range) {
                nearest = edge
                range = Math.abs(edge - target)
            }
        }
        return nearest
    }
}

export function connector(text: string) {
    return /^(?:ثم|و|أو|مع|من|في|على|إلى|بعد|قبل|بين|عن)[،.؟!]*$/u.test(text)
}

/** Prefer pauses, then refine word timings where speech runs together. */
export function boundaries(
    audio: Float32Array,
    words: readonly TimedWord[],
    primary: Language,
    alternative: Reading,
) {
    const duration = audio.length / RATE
    const cuts = [0]
    const links = new Set<number>()
    const omissions = new Set<number>()
    let first = Infinity
    let last = 0
    for (let i = 0; i + FRAME <= audio.length; i += FRAME) {
        let energy = 0
        for (let j = i; j < i + FRAME; j++) energy += audio[j] ** 2
        if (energy < FRAME * 0.005 ** 2) continue
        if (!last) first = i / RATE
        const midpoint = (last + i) / (2 * RATE)
        if (last && i - last >= FRAME * 8 && midpoint - cuts.at(-1)! >= 0.36 && duration - midpoint >= 0.36)
            cuts.push(midpoint)
        last = i + FRAME
    }
    cuts.push(duration)
    const near = quietEdges(audio)
    function insert(time: number, spacing = 0.42) {
        if (time > 0 && time < duration && !cuts.some((c) => Math.abs(time - c) < spacing)) cuts.push(time)
    }
    // A decoder often emits its last token before the sound ends. When it
    // skips a name, use the two acoustic edges closest to the emission gap.
    let end = 0
    for (const word of words) {
        const gap = word.start - end
        if ((end || word.start - first >= 0.28) && gap >= (connector(word.text) ? 0.55 : 0.68)) {
            const joined = word.end - word.start > 1 && gap >= 0.8
            const from = end ? near(end + (joined ? 0.14 : 0.23), 0.2) : 0
            const to =
                (joined ? near(word.start, 0.09) : undefined) ??
                (connector(word.text) ? near(word.start - 0.03, gap < 0.68 ? 0.11 : 0.07) : undefined) ??
                near(word.start - (end ? 0.15 : 0.25), 0.21)
            if (primary === 'ar' && from !== undefined && to && to - from >= 0.28) {
                if (from) insert(from, 0.28)
                // If the other worker heard a name inside a longer omission,
                // check both sides for a short word between successive names.
                const anchor = alternative.words.find(
                    (w) => w.start !== undefined && Math.abs(w.start - from) < 0.2,
                )
                if (from && to - from > 1.2 && anchor?.end && anchor.end < to - 0.65) {
                    const left = near(anchor.end + 0.15, 0.13)
                    const right = left && near(left + 0.32, 0.09)
                    if (left && right && right < to - 0.3) {
                        insert(left, 0.25)
                        insert(right, 0.25)
                        if (cuts.includes(left) && cuts.includes(right)) links.add(left)
                        const finish = near(word.start - 0.35, 0.15)
                        if (finish && finish > right + 0.3) insert(finish, 0.25)
                    }
                }
                insert(to, 0.28)
            } else {
                if (end) insert(end + 0.1)
                insert(word.start - 0.1)
                // An English transcript can skip a whole Arabic word. Only
                // flag interior gaps with acoustic evidence of both edges.
                if (
                    primary === 'en' &&
                    end &&
                    from &&
                    to &&
                    from > end &&
                    to < word.start &&
                    to - from >= 0.3 &&
                    cuts.includes(end + 0.1) &&
                    cuts.includes(word.start - 0.1)
                )
                    omissions.add(end + 0.1)
            }
        }
        end = word.end
    }
    const tail = last / RATE - end
    if (tail >= 0.48) {
        const from = near(end + 0.3, 0.18) ?? end + 0.1
        insert(from)
        if (tail >= 1.25 && primary === 'en') {
            const edge = near(from + 0.36, 0.1)
            if (edge) insert(edge, 0.26)
        }
    }
    // When the other reading is sparse, a long Arabic token can span
    // speech in both languages. Check for a switch inside that interval.
    if (primary === 'ar') {
        for (const word of words) {
            if (word.end - word.start < 1 || protectedWords([word])) continue
            const overlapping = alternative.words.some(
                (other) =>
                    other.start !== undefined && other.start > word.start + 0.2 && other.start < word.end,
            )
            // The other worker may start only at the second product. Keep
            // the opening Arabic verb if its timing spans the first name.
            const missedOpening =
                word === words[0] && words.length > 1 && (alternative.words[0]?.start ?? 0) > word.end
            if (alternative.words.length >= words.length && !overlapping && !missedOpening) continue
            const from = near(word.start + 0.4, 0.18)
            if (from) insert(from, 0.28)
        }
    }
    // A short linking word can fall between two names with no break.
    // Preserve its own interval even when both adjacent words are English.
    for (const [i, word] of words.entries()) {
        const next = words[i + 1]
        if (!i || !next) continue
        const previous = words[i - 1]
        if (connector(word.text) || (previous.end === word.start && word.end === next.start)) {
            if (i > 1 && connector(word.text))
                insert(near(previous.start - 0.05, 0.15) ?? previous.start, 0.26)
            insert(near(word.start - 0.06, 0.14) ?? word.start, 0.26)
            if (next.start - word.end < 0.68) insert(near(next.start - 0.05, 0.14) ?? next.start, 0.26)
        }
        if (
            primary !== 'ar' ||
            word.end - word.start < 0.19 ||
            next.start - word.end > (connector(previous.text) ? 0.68 : 0.58)
        )
            continue
        const from = near(word.start - 0.08, 0.17)
        const to = near(word.end + 0.07, 0.17)
        if (from && to && to - from >= 0.28 && to < next.start && from > previous.start + 0.25) {
            insert(from, 0.28)
            insert(to, 0.28)
        }
    }
    // Sustained speech may contain no pauses. Use actual word onsets to
    // split longer passages without chopping through a word or a spoken ID.
    for (const [index, word] of words.entries()) {
        if (word.start < first + 0.25 || word.start < 0.6 || word.start >= duration - 0.6) continue
        const previous = words[index - 1]
        const afterWord =
            previous &&
            word.start - previous.end > 0.2 &&
            cuts.some((c) => Math.abs(c - previous.start) < 0.06)
        if (afterWord && word.start - previous.start >= 0.68) insert(word.start - 0.1)
        else if (!cuts.some((c) => Math.abs(c - word.start) < 0.8)) insert(word.start)
    }
    return { cuts: cuts.sort((a, b) => a - b), links, omissions, voicedUntil: last / RATE }
}

export function protectedWords(words: readonly Word[]) {
    if (!words.length) return false
    const text = TranscriptManager.wordsToText(words)
    return (
        words.some((w) => w.originalText !== undefined) ||
        requiresNumericReview(text, text, 'ar') ||
        requiresNumericReview(text, text, 'en')
    )
}
