import { VoiceModelError, type ModelManager } from '../models/ModelManager'
import type { EngineOptions, SpeechEngine } from '../types'
import { combineReadings, type Language } from '../voice-to-form/bilingual'
import { fieldLabels, type VoiceField } from '../voice-to-form/parser'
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
    private heardSpeech = false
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
        const previews = { ar: '', en: '' }
        const matches = { ar: 0, en: 0 }
        let last = ''
        const progress = { ar: [0, 0], en: [0, 0] }
        await Promise.all(
            languages.map((lang) =>
                this.engines[lang].initialize({
                    ...options,
                    onPartial: (text) => {
                        previews[lang] = text
                        matches[lang] = this.fields.length ? fieldLabels(text, this.fields).length : Number(!!text)
                        const selected =
                            matches.ar === matches.en ? this.preferred : matches.ar > matches.en ? 'ar' : 'en'
                        if (previews[selected] !== last) {
                            last = previews[selected]
                            options.onPartial(last)
                        }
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
        await Promise.all(this.active.map((lang) => this.engines[lang].start()))
        this.signal?.throwIfAborted()
        if (this.active.length === 2) this.ensureAudioCapacity(0)
    }

    async acceptAudio(samples: Float32Array) {
        if (this.active.length === 2) {
            const maximum = this.maximumSamples()
            // Variable microphone warm-up time can shift a short word into
            // another decoder frame. Keep the same pre-roll for both models
            // and their timestamps. Never trim silence once speech begins.
            const waiting = !this.heardSpeech
            if (waiting) {
                const onset = samples.findIndex((value) => Math.abs(value) >= 0.005)
                const quiet = onset < 0 ? samples.length : onset
                const preRoll = Math.min(maximum, RATE * 0.31)
                const drop = Math.max(0, this.length + quiet - preRoll)
                if (drop && drop < this.length) this.audio?.copyWithin(0, drop, this.length)
                this.length = Math.max(0, this.length - drop)
                samples = samples.subarray(Math.max(0, quiet - preRoll))
                this.heardSpeech = onset >= 0
            }
            const count = Math.min(samples.length, Math.max(0, maximum - this.length))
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
    }

    private maximumSamples() {
        const duration = Number.isFinite(this.maxDuration) ? Math.max(0, this.maxDuration) : 180
        return Math.floor(duration * RATE)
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

    async stop() {
        try {
            const audio = this.audio
            if (!audio) return await this.engines[this.preferred].stop()
            const [ar, en] = await Promise.all(languages.map((lang) => this.engines[lang].stopWithWords()))
            this.signal?.throwIfAborted()
            if (!this.fields.length) {
                const result = await combineDictation(
                    { ar, en },
                    this.preferred,
                    audio.subarray(0, this.length),
                    (samples) => {
                        this.signal?.throwIfAborted()
                        return this.engines.en.detect(samples)
                    },
                    (language, samples) => {
                        this.signal?.throwIfAborted()
                        return this.engines[language].decodeSection(samples)
                    },
                )
                this.signal?.throwIfAborted()
                return { text: result.text, originalText: result.originalText }
            }
            const result = await combineReadings(
                { ar, en },
                this.fields,
                this.preferred,
                this.length / RATE,
                async ({ start, end, language, empty }) => {
                    this.signal?.throwIfAborted()
                    if (end * RATE > this.length) return
                    const raw = audio.subarray(Math.round(start * RATE), Math.round(end * RATE))
                    const value = isolateValue(raw)
                    const section = snapValueEdges(value)
                    const detected = await this.engines.en.detect(section)
                    this.signal?.throwIfAborted()
                    const selected = detected ?? (empty ? (language === 'ar' ? 'en' : 'ar') : undefined)
                    if (!selected || (selected === language && !empty)) return
                    const decoded = await this.engines[selected].decodeSection(section)
                    this.signal?.throwIfAborted()
                    // Internal punctuation in a sub-second name can mark the
                    // following label leaking into the English reading.
                    const possibleOverlap =
                        empty && selected === 'en' && section.length < RATE && /[,.;!?]\s/u.test(decoded)
                    if (decoded && !possibleOverlap) return decoded
                    const retry = snapValueEdges(value, true)
                    if (retry.byteOffset !== section.byteOffset || retry.length !== section.length) {
                        const retried = await this.engines[selected].decodeSection(retry)
                        this.signal?.throwIfAborted()
                        if (retried) return retried
                    }
                    if (decoded) return decoded
                    if (!empty || selected !== language) return
                    const other = language === 'ar' ? 'en' : 'ar'
                    return this.engines[other].decodeSection(section)
                },
            )
            this.signal?.throwIfAborted()
            return { text: result.text, originalText: result.originalText }
        } finally {
            this.clearAudio()
        }
    }

    private clearAudio() {
        this.audio?.fill(0)
        this.audio = undefined
        this.length = 0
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
