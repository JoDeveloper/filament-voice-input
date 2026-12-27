/**
 * Streaming mono resampler for microphone input.
 *
 * TinyASR consumes 16 kHz, mono, normalized Float32 PCM. A browser's
 * AudioContext is free to run at 44.1, 48, or another native device rate, so
 * the resampler keeps a small window of source samples and applies a
 * windowed-sinc low-pass filter before emitting 640-sample blocks.
 */
export interface AudioResamplerOptions {
    inputSampleRate: number
    outputSampleRate?: number
    chunkSize?: number
}

const DEFAULT_OUTPUT_RATE = 16_000
const DEFAULT_CHUNK_SIZE = 640
const FILTER_HALF_WIDTH = 16

export class AudioResampler {
    private readonly inputSampleRate: number
    private readonly outputSampleRate: number
    private readonly chunkSize: number
    private readonly sourcePerOutput: number
    private readonly cutoff: number
    private source: number[] = []
    private sourceStart = 0
    private sourcePosition = 0
    private totalInput = 0
    private output: number[] = []

    constructor(options: AudioResamplerOptions | number) {
        const inputSampleRate = typeof options === 'number' ? options : options.inputSampleRate
        const outputSampleRate =
            typeof options === 'number' ? DEFAULT_OUTPUT_RATE : (options.outputSampleRate ?? DEFAULT_OUTPUT_RATE)
        const chunkSize =
            typeof options === 'number' ? DEFAULT_CHUNK_SIZE : (options.chunkSize ?? DEFAULT_CHUNK_SIZE)

        if (!Number.isFinite(inputSampleRate) || inputSampleRate <= 0) {
            throw new RangeError('inputSampleRate must be a positive number')
        }
        if (!Number.isFinite(outputSampleRate) || outputSampleRate <= 0) {
            throw new RangeError('outputSampleRate must be a positive number')
        }
        if (!Number.isInteger(chunkSize) || chunkSize < 1) {
            throw new RangeError('chunkSize must be a positive integer')
        }

        this.inputSampleRate = inputSampleRate
        this.outputSampleRate = outputSampleRate
        this.chunkSize = chunkSize
        this.sourcePerOutput = inputSampleRate / outputSampleRate

        // Frequencies above the target Nyquist need to be removed before a
        // downsample. The small margin leaves room for the transition band.
        this.cutoff = 0.5 * Math.min(1, outputSampleRate / inputSampleRate) * 0.92
    }

    get inputRate(): number {
        return this.inputSampleRate
    }

    get outputRate(): number {
        return this.outputSampleRate
    }

    /** Add source-rate samples and return all complete output blocks. */
    push(samples: Float32Array): Float32Array[] {
        if (samples.length === 0) return []

        for (let index = 0; index < samples.length; index++) {
            const sample = samples[index]
            this.source.push(Number.isFinite(sample) ? Math.max(-1, Math.min(1, sample)) : 0)
        }
        this.totalInput += samples.length

        return this.produce(false)
    }

    /**
     * Flush the filter tail, padding its finite impulse response with the last
     * input sample. The resampler is reset and can be reused for another take.
     */
    flush(): Float32Array[] {
        const blocks = this.produce(true)
        this.reset()
        return blocks
    }

    reset(): void {
        this.source = []
        this.sourceStart = 0
        this.sourcePosition = 0
        this.totalInput = 0
        this.output = []
    }

    private produce(flush: boolean): Float32Array[] {
        const blocks: Float32Array[] = []
        const lastInput = this.totalInput - 1

        // Keep enough samples on the right side of the kernel for a normal
        // streaming output. During flush, the right side is edge-padded.
        while (
            this.sourcePosition < this.totalInput &&
            (flush || this.sourcePosition + FILTER_HALF_WIDTH < this.totalInput)
        ) {
            this.output.push(this.sampleAt(this.sourcePosition, flush, lastInput))
            this.sourcePosition += this.sourcePerOutput

            if (this.output.length === this.chunkSize) {
                blocks.push(Float32Array.from(this.output))
                this.output = []
            }
        }

        // A bounded source window is important on long recordings. Samples to
        // the left of the next kernel can never be used again.
        const keepFrom = Math.max(this.sourceStart, Math.floor(this.sourcePosition) - FILTER_HALF_WIDTH - 2)
        const drop = keepFrom - this.sourceStart
        if (drop > 0) {
            this.source.splice(0, drop)
            this.sourceStart = keepFrom
        }

        if (flush && this.output.length > 0) {
            blocks.push(Float32Array.from(this.output))
        }

        return blocks
    }

    private sampleAt(position: number, flush: boolean, lastInput: number): number {
        const center = Math.floor(position)
        const fraction = position - center
        let weighted = 0
        let weightTotal = 0

        for (let offset = -FILTER_HALF_WIDTH + 1; offset <= FILTER_HALF_WIDTH; offset++) {
            let index = center + offset
            if (index < this.sourceStart) index = this.sourceStart
            if (index > lastInput) {
                if (!flush) continue
                index = lastInput
            }

            const distance = offset - fraction
            const absoluteDistance = Math.abs(distance)
            if (absoluteDistance >= FILTER_HALF_WIDTH) continue

            const sinc =
                absoluteDistance < 1e-8 ? 1 : Math.sin(2 * Math.PI * this.cutoff * distance) / (Math.PI * distance)
            const window = 0.5 + 0.5 * Math.cos((Math.PI * distance) / FILTER_HALF_WIDTH)
            const weight = sinc * window
            weighted += this.source[index - this.sourceStart] * weight
            weightTotal += weight
        }

        if (Math.abs(weightTotal) < 1e-8) return 0
        return Math.max(-1, Math.min(1, weighted / weightTotal))
    }
}
