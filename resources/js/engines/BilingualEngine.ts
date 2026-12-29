import { VoiceModelError, type ModelManager } from '../models/ModelManager'
import type { EngineOptions, SpeechEngine } from '../types'
import { combineReadings, type Language } from '../voice-to-form/bilingual'
import { fieldLabels, type VoiceField } from '../voice-to-form/parser'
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

/** Both workers receive the same microphone frames. Only short field spans are decoded again. */
export class BilingualEngine implements SpeechEngine {
    private readonly engines: Record<Language, TinyAsrEngine>
    private active: Language[] = []
    private preferred: Language = 'ar'
    private signal?: AbortSignal
    private audio?: Float32Array
    private length = 0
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
                        matches[lang] = fieldLabels(text, this.fields).length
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
        // Bound transient PCM to 60 seconds (3.84 MB), even if the form permits longer dictation.
        if (this.active.length === 2) this.audio = new Float32Array(RATE * 60)
    }

    async acceptAudio(samples: Float32Array) {
        if (this.audio && this.length < this.audio.length)
            this.audio.set(samples.subarray(0, this.audio.length - this.length), this.length)
        this.length += samples.length
        await Promise.all(this.active.map((lang) => this.engines[lang].acceptAudio(samples)))
    }

    async stop() {
        try {
            const audio = this.audio
            if (!audio) return await this.engines[this.preferred].stop()
            const [ar, en] = await Promise.all(languages.map((lang) => this.engines[lang].stopWithWords()))
            this.signal?.throwIfAborted()
            const result = await combineReadings(
                { ar, en },
                this.fields,
                this.preferred,
                this.length / RATE,
                async ({ start, end, language, empty }) => {
                    this.signal?.throwIfAborted()
                    if (end * RATE > audio.length) return
                    const section = isolateValue(
                        audio.subarray(Math.round(start * RATE), Math.round(end * RATE)),
                    )
                    const detected = await this.engines.en.detect(section)
                    this.signal?.throwIfAborted()
                    if (!detected || (detected === language && !empty)) return
                    return this.engines[detected].decodeSection(section)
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
