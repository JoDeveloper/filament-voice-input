import { VoiceModelError, type ModelManager } from '../models/ModelManager'
import type { EngineOptions, SpeechEngine } from '../types'
import { combineReadings, type Language, type Reading } from '../voice-to-form/bilingual'
import { BilingualPreview, type SpeechDecoder } from './BilingualPreview'
import { fieldLabels, type VoiceField } from '../voice-to-form/parser'
import { productReading } from '../voice-to-form/product-reading'
import { combineDictation } from './combineDictation'
import { TinyAsrEngine } from './TinyAsrEngine'

const RATE = 16_000
const languages = ['ar', 'en'] as const

// Word timestamps may include part of the adjacent label. If there is a short
// pause nearby, place the cut inside it. Leave continuous speech untouched.
function isolateValue(samples: Float32Array) {
    const block = RATE * 0.02
    const scan = Math.min(RATE * 0.5, samples.length * 0.4)
    function boundary(reverse: boolean) {
        let quiet = 0
        for (let offset = 0; offset + block <= scan; offset += block) {
            const from = reverse ? samples.length - offset - block : offset
            let energy = 0
            for (let i = from; i < from + block; i++) energy += samples[i] ** 2
            quiet = energy / block < 0.005 ** 2 ? quiet + 1 : 0
            if (quiet === 3) return offset
        }
        return 0
    }
    const value = samples.subarray(boundary(false), samples.length - boundary(true))
    return value.length >= RATE * 0.25 ? value : samples
}

// Decoder word timestamps often include the end of a field label and the
// start of the next one. When speech has a brief dip at either boundary, use
// it to isolate the value before the short second-pass decode.
function snapValueEdges(samples: Float32Array, wide = false) {
    const window = RATE * 0.01
    const step = RATE * 0.005
    const duration = samples.length / RATE
    function nearest(target: number, radius: number) {
        let best: number | undefined
        let energyBest = 0.005 ** 2
        for (
            let start = Math.max(0, Math.floor((target - radius) * RATE));
            start + window <= samples.length && start / RATE <= target + radius;
            start += step
        ) {
            let energy = 0
            for (let i = start; i < start + window; i++) energy += samples[i] ** 2
            energy /= window
            if (energy < energyBest) {
                energyBest = energy
                best = start + window / 2
            }
        }
        return best
    }
    // Search close to the recognizer's label boundaries. A wider search can
    // mistake a stop consonant inside a short name for its onset or end.
    const start = nearest(wide ? 0.22 : 0.08, wide ? 0.18 : 0.12)
    const end = nearest(duration - (wide ? 0.09 : 0.04), wide ? 0.19 : 0.06)
    // A trailing label may already have started before its timestamp.
    // Back off one decoder frame only on the first read of a short value.
    const from = start ?? 0
    const backoff = !wide && duration <= 1.5 ? RATE * 0.04 : 0
    const to = end ?? samples.length - backoff
    return to - from >= RATE * 0.25 ? samples.subarray(from, to) : samples
}

/** Both workers receive the same microphone frames. Only short field spans are decoded again. */
export class BilingualEngine implements SpeechEngine {
    private readonly engines: Record<Language, TinyAsrEngine>
    private active: Language[] = []
    private preferred: Language = 'ar'
    private signal?: AbortSignal
    private audio?: Float32Array
    private length = 0
    private padding = 0
    private heardSpeech = false
    private onPartial?: EngineOptions['onPartial']
    private preview?: BilingualPreview
    maxDuration = 180
    fields: VoiceField[] = []

    constructor(models: ModelManager) {
        this.engines = { ar: new TinyAsrEngine(models), en: new TinyAsrEngine(models) }
    }

    get workletUrl() {
        return this.engines[this.preferred].workletUrl
    }

    get recordingLanguages() {
        return this.active
    }

    async initialize(options: EngineOptions) {
        this.signal = options.signal
        this.active = []
        this.onPartial = options.onPartial
        const progress = { ar: [0, 0], en: [0, 0] }
        await Promise.all(
            languages.map((lang) =>
                this.engines[lang].initialize({
                    ...options,
                    onPartial: (text) => {
                        if (this.active.length === 1) options.onPartial(text)
                        else this.preview?.changed()
                    },
                    onProgress: (loaded, total) => {
                        progress[lang] = [loaded, total]
                        options.onProgress(progress.ar[0] + progress.en[0], progress.ar[1] + progress.en[1])
                    },
                }),
            ),
        )
    }

    async loadModel(language: string) {
        const results = await Promise.allSettled(languages.map((lang) => this.engines[lang].loadModel(lang)))
        this.signal?.throwIfAborted()
        this.active = languages.filter((_, i) => results[i].status === 'fulfilled')
        const primary = language.startsWith('ar') ? 'ar' : 'en'
        if (!this.active.length) {
            const failure = results[languages.indexOf(primary)]
            if (failure.status === 'rejected') throw failure.reason
        }
        // A partial installation can still dictate. Surface integrity and worker failures.
        for (const result of results) {
            if (result.status === 'fulfilled') continue
            const error = result.reason
            if (
                !(error instanceof VoiceModelError) ||
                !['missingAsset', 'languageUnsupported', 'network', 'timeout'].includes(error.code)
            )
                throw error
        }
        this.preferred = this.active.includes(primary) ? primary : this.active[0]
    }

    async start() {
        this.clearAudio()
        const numericForm = this.fields.some((field) => field.type !== 'text')
        await Promise.all(this.active.map((lang) => this.engines[lang].start(lang === 'en' && numericForm)))
        this.signal?.throwIfAborted()
        if (this.active.length === 2) {
            this.ensureAudioCapacity(0)
            this.preview = new BilingualPreview(
                this.engines,
                this.preferred,
                (readings, audio, decoder) => this.combine(readings, audio, decoder, true),
                this.onPartial!,
                this.signal!,
            )
        }
    }

    async acceptAudio(samples: Float32Array) {
        if (this.active.length === 2) {
            // Variable microphone warm-up time can shift a short word into
            // another decoder frame. Keep the same pre-roll for both models
            // and their timestamps. Never trim silence once speech begins.
            const waiting = !this.heardSpeech
            if (waiting) {
                const onset = samples.findIndex((value) => Math.abs(value) >= 0.005)
                const quiet = onset < 0 ? samples.length : onset
                const preRoll = Math.min(this.maximumSamples(), RATE * 0.31)
                // When speech starts immediately, supply the missing left
                // context without waiting or sacrificing the end of the recording.
                if (onset >= 0 && this.length + quiet < preRoll) {
                    this.padding = preRoll - this.length - quiet
                    this.audio!.copyWithin(this.padding, 0, this.length)
                    this.audio!.fill(0, 0, this.padding)
                    this.length += this.padding
                }
                const drop = Math.max(0, this.length + quiet - preRoll)
                if (drop && drop < this.length) this.audio?.copyWithin(0, drop, this.length)
                this.length = Math.max(0, this.length - drop)
                samples = samples.subarray(Math.max(0, quiet - preRoll))
                this.heardSpeech = onset >= 0
            }
            const count = Math.min(samples.length, Math.max(0, this.maximumSamples() - this.length))
            if (count > 0) {
                this.ensureAudioCapacity(this.length + count)
                this.audio?.set(samples.subarray(0, count), this.length)
                this.length += count
            }
            if (waiting) {
                if (!this.heardSpeech) return
                if (this.audio && this.length > count) {
                    // The workers copy input before dispatch. Send retained
                    // pre-roll first, even if this frame exceeds the replay cap.
                    const lead = this.audio.subarray(0, this.length - count)
                    await Promise.all(this.active.map((lang) => this.engines[lang].acceptAudio(lead)))
                }
            }
        }
        await Promise.all(this.active.map((lang) => this.engines[lang].acceptAudio(samples)))
        // Align only after both workers have processed the same microphone frame.
        if (this.audio) this.preview?.update(this.audio, this.length)
    }

    private maximumSamples() {
        const duration = Number.isFinite(this.maxDuration) ? Math.max(0, this.maxDuration) : 180
        return Math.floor(duration * RATE) + this.padding
    }

    private ensureAudioCapacity(required: number) {
        const maximum = this.maximumSamples()
        const target = Math.min(maximum, Math.max(0, Math.ceil(required)))
        if (this.audio && this.audio.length >= target) return
        const previous = this.audio
        const capacity = Math.min(maximum, Math.max(target, RATE, (previous?.length ?? 0) * 2))
        const grown = new Float32Array(capacity)
        if (previous) {
            grown.set(previous.subarray(0, this.length))
            previous.fill(0)
        }
        this.audio = grown
    }

    private async combine(
        readings: Record<Language, Reading>,
        audio: Float32Array,
        decoder: SpeechDecoder,
        preview = false,
    ) {
        if (!this.fields.length || !languages.some((lang) => fieldLabels(readings[lang].text, this.fields).length)) {
            if (this.fields.length) {
                const product = await productReading(readings, this.fields, this.preferred, audio, decoder, preview)
                if (product) return product
            }
            return combineDictation(readings, this.preferred, audio, decoder.detect, decoder.decode)
        }
        return combineReadings(
            readings,
            this.fields,
            this.preferred,
            audio.length / RATE,
            async ({ start, end, language, empty }) => {
                if (end * RATE > audio.length) return
                const raw = audio.subarray(Math.round(start * RATE), Math.round(end * RATE))
                const value = isolateValue(raw)
                const section = snapValueEdges(value)
                const detected = await decoder.detect(section)
                const selected = detected ?? (empty ? (language === 'ar' ? 'en' : 'ar') : undefined)
                if (!selected || (selected === language && !empty)) return
                const decoded = await decoder.decode(selected, section)
                // Internal punctuation in a sub-second name can mark the
                // following label leaking into the English reading.
                const possibleOverlap =
                    empty && selected === 'en' && section.length < RATE && /[,.;!?]\s/u.test(decoded)
                if (decoded && !possibleOverlap) return decoded
                const retry = snapValueEdges(value, true)
                if (retry.byteOffset !== section.byteOffset || retry.length !== section.length) {
                    const retried = await decoder.decode(selected, retry)
                    if (retried) return retried
                }
                if (decoded) return decoded
                if (!empty || selected !== language) return
                const other = language === 'ar' ? 'en' : 'ar'
                return decoder.decode(other, section)
            },
        )
    }

    async stop() {
        this.closePreview()
        try {
            const audio = this.audio
            if (!audio) return await this.engines[this.preferred].stop()
            const [ar, en] = await Promise.all(languages.map((lang) => this.engines[lang].stopWithWords()))
            this.signal?.throwIfAborted()
            const result = await this.combine({ ar, en }, audio.subarray(0, this.length), {
                detect: (samples) => {
                    this.signal?.throwIfAborted()
                    return this.engines.en.detect(samples)
                },
                decode: (lang, samples) => {
                    this.signal?.throwIfAborted()
                    return this.engines[lang].decodeSection(samples)
                },
            })
            this.signal?.throwIfAborted()
            return { text: result.text, originalText: result.originalText }
        } finally {
            this.clearAudio()
        }
    }

    private closePreview() {
        this.preview?.dispose()
        this.preview = undefined
    }

    private clearAudio() {
        this.closePreview()
        this.audio?.fill(0)
        this.audio = undefined
        this.length = 0
        this.padding = 0
        this.heardSpeech = false
    }

    async cancel() {
        this.clearAudio()
        await Promise.all(languages.map((lang) => this.engines[lang].cancel()))
    }

    async dispose() {
        this.clearAudio()
        await Promise.all(languages.map((lang) => this.engines[lang].dispose()))
    }
}
