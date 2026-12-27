export interface VoiceActivityDetectorOptions {
    sampleRate?: number
    threshold?: number
    silenceTimeout?: number
}

export interface VoiceActivityResult {
    rms: number
    speaking: boolean
    silentSeconds: number
    timedOut: boolean
}

/** A conservative local energy detector used only for optional auto-stop. */
export class VoiceActivityDetector {
    private readonly sampleRate: number
    private readonly threshold: number
    private readonly silenceTimeout: number
    private silentSeconds = 0
    private timedOut = false

    constructor(options: VoiceActivityDetectorOptions = {}) {
        this.sampleRate = options.sampleRate ?? 16_000
        this.threshold = options.threshold ?? 0.008
        this.silenceTimeout = Math.max(0, options.silenceTimeout ?? 0)
    }

    process(samples: Float32Array): VoiceActivityResult {
        let sum = 0
        for (const sample of samples) sum += sample * sample
        const rms = samples.length === 0 ? 0 : Math.sqrt(sum / samples.length)
        return this.update(rms, samples.length / this.sampleRate)
    }

    update(rms: number, durationSeconds: number): VoiceActivityResult {
        const safeRms = Number.isFinite(rms) && rms >= 0 ? rms : 0
        const duration = Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : 0
        const speaking = safeRms >= this.threshold

        if (speaking) {
            this.silentSeconds = 0
            this.timedOut = false
        } else {
            this.silentSeconds += duration
            if (this.silenceTimeout > 0 && this.silentSeconds >= this.silenceTimeout) {
                this.timedOut = true
            }
        }

        return {
            rms: safeRms,
            speaking,
            silentSeconds: this.silentSeconds,
            timedOut: this.timedOut,
        }
    }

    reset(): void {
        this.silentSeconds = 0
        this.timedOut = false
    }

    get isTimedOut(): boolean {
        return this.timedOut
    }
}
