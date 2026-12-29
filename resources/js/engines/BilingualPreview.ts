import type { Language, Reading } from '../voice-to-form/bilingual'
import { RATE } from './dictationBoundaries'
import { TranscriptManager } from './TranscriptManager'
import type { TinyAsrEngine } from './TinyAsrEngine'
import type { Word } from './TinyAsrRuntime'

export type SpeechDecoder = {
    detect: (samples: Float32Array) => Promise<Language | undefined>
    decode: (language: Language, samples: Float32Array) => Promise<string>
}
type Combine = (
    readings: Record<Language, Reading>,
    audio: Float32Array,
    decoder: SpeechDecoder,
) => Promise<{ text: string }>

const INTERVAL = RATE * 0.32
const WINDOW = RATE * 12
const MAX_SECTION = RATE * 2.2

function reading(words: readonly Word[], from: number, until: number): Reading {
    const selected = words
        .filter(({ start }) =>
            start === undefined
                ? !from
                : Math.round(start * RATE) >= from && Math.round(start * RATE) < until,
        )
        .map((word) => ({
            ...word,
            start: word.start === undefined ? undefined : Math.max(0, word.start - from / RATE),
            end: word.end === undefined ? undefined : Math.max(0, word.end - from / RATE),
        }))
    return { words: selected, text: TranscriptManager.wordsToText(selected) }
}

// Avoid flashing a phonetic spelling when one decoder revises its open words.
// Give the next reading a chance to restore the missing language.
function lostLanguage(previous: string, next: string) {
    return (
        (/\p{Script=Arabic}/u.test(previous) && !/\p{Script=Arabic}/u.test(next)) ||
        (/[a-z]/i.test(previous) && !/[a-z]/i.test(next))
    )
}

/** One job at a time, independent of the microphone queue. Stop always uses fresh readings. */
export class BilingualPreview {
    private busy = false
    private disposed = false
    private dirty = false
    private next = 0
    private revisit = Infinity
    private offset = 0
    private prefix = ''
    private last = ''
    private holdUntil = 0
    private snapshot?: Float32Array
    private detections = new Map<string, Language | undefined>()
    private sections = new Map<string, string>()

    constructor(
        private engines: Record<Language, Pick<TinyAsrEngine, 'previewWords' | 'detect' | 'decodeSection'>>,
        private preferred: Language,
        private combine: Combine,
        private emit: (text: string) => void,
        private signal: AbortSignal,
    ) {}

    changed() {
        this.dirty = true
    }

    update(audio: Float32Array, length: number) {
        if (this.busy || this.disposed || this.signal.aborted || length < this.next) return
        if (!this.dirty && length < this.revisit) return
        // One trailing pass catches corrected timings even if no new text arrives.
        this.revisit = this.dirty ? length + RATE * 0.48 : Infinity
        this.dirty = false
        this.busy = true
        this.next = length + INTERVAL
        const words = { ar: this.engines.ar.previewWords, en: this.engines.en.previewWords }
        // Freeze older words for display only, at a word boundary when possible.
        const advance = length - this.offset > WINDOW
        let until = length
        if (advance) {
            const target = this.offset + RATE * 8
            const other = this.preferred === 'ar' ? 'en' : 'ar'
            const starts = [...words[this.preferred], ...words[other]]
                .flatMap((w) => (w.start === undefined ? [] : [Math.round(w.start * RATE)]))
                .filter((start) => start > this.offset + 4 * RATE && start < this.offset + 11 * RATE)
            until = starts.reduce(
                (best, start) => (Math.abs(start - target) < Math.abs(best - target) ? start : best),
                starts[0] ?? target,
            )
        }
        const readings = {
            ar: reading(words.ar, this.offset, until),
            en: reading(words.en, this.offset, until),
        }
        const fallback = readings[this.preferred].text || readings.ar.text || readings.en.text
        // Growing the main audio buffer erases the previous allocation.
        const clip = audio.slice(this.offset, until)
        this.snapshot = clip
        const started = performance.now()
        void this.combine(readings, clip, {
            detect: (samples) =>
                this.cached(this.detections, 'lid', samples, () => this.engines.en.detect(samples)),
            decode: (lang, samples) => {
                // File decoding a growing phrase can starve microphone frames on the
                // same worker. Reuse its streaming words for long live sections.
                // Silence after a short name must not turn it into a long
                // section and replace an earlier decode with an empty span.
                if (samples.length > MAX_SECTION) {
                    let end = samples.length
                    while (end && Math.abs(samples[end - 1]) < 0.005) end--
                    if (end) samples = samples.subarray(0, end + RATE * 0.2)
                }
                if (samples.length > MAX_SECTION) {
                    const from = samples.byteOffset / Float32Array.BYTES_PER_ELEMENT
                    return Promise.resolve(reading(readings[lang].words, from, from + samples.length).text)
                }
                return this.cached(this.sections, lang, samples, () =>
                    this.engines[lang].decodeSection(samples),
                )
            },
        })
            .catch(() => ({ text: fallback }))
            .then(({ text }) => {
                if (this.disposed || this.signal.aborted) return
                const combined = [this.prefix, text || fallback].filter(Boolean).join(' ')
                if (advance) {
                    this.prefix = combined
                    this.offset = until
                    this.dirty = true
                    this.next = length
                } else if (combined !== this.last) {
                    if (lostLanguage(this.last, combined) && length < this.holdUntil) {
                        this.revisit = Math.min(this.revisit, this.holdUntil)
                        return
                    }
                    this.last = combined
                    this.holdUntil = length + RATE * 1.28
                    this.emit(combined)
                }
            })
            .finally(() => {
                clip.fill(0)
                this.snapshot = undefined
                this.busy = false
                // Give slower workers time to drain queued microphone frames.
                const cost = (performance.now() - started) / 1000
                if (cost > 0.16) this.next = Math.max(this.next, length + Math.ceil(cost * RATE * 2))
            })
    }

    // Integer microphone offsets identify immutable sections of this recording.
    // Cache only results, never retain a view into a previous audio buffer.
    private async cached<T>(
        cache: Map<string, T>,
        kind: string,
        samples: Float32Array,
        read: () => Promise<T>,
    ) {
        this.signal.throwIfAborted()
        if (this.disposed) throw new Error('cancelled')
        const key =
            kind +
            ':' +
            (this.offset + samples.byteOffset / Float32Array.BYTES_PER_ELEMENT) +
            ':' +
            samples.length
        if (cache.has(key)) return cache.get(key)!
        const value = await read()
        if (!this.disposed && !this.signal.aborted) {
            if (cache.size >= 128) cache.delete(cache.keys().next().value!)
            cache.set(key, value)
        }
        return value
    }

    dispose() {
        this.disposed = true
        this.snapshot?.fill(0)
        this.detections.clear()
        this.sections.clear()
        this.prefix = this.last = ''
    }
}
