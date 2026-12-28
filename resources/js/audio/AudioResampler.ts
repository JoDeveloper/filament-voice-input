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
const TAPS = FILTER_HALF_WIDTH * 2
const LEFT = FILTER_HALF_WIDTH - 1
const INPUT_BLOCK = 128
const WINDOW_STEP = Math.PI / FILTER_HALF_WIDTH

export class AudioResampler {
    private readonly inputSampleRate: number
    private readonly outputSampleRate: number
    private readonly chunkSize: number
    private readonly sourcePerOutput: number
    private readonly sincStep: number
    private readonly weights = new Float64Array(TAPS)
    private readonly angles = new Float64Array(TAPS * 4)
    private weightSum = 0
    private readonly source = new Float32Array(INPUT_BLOCK + TAPS)
    private sourceStart = -LEFT
    private sourcePosition = 0
    private totalInput = 0
    private output: Float32Array
    private outputLength = 0

    constructor(options: AudioResamplerOptions | number) {
        const inputSampleRate = typeof options === 'number' ? options : options.inputSampleRate
        const outputSampleRate =
            typeof options === 'number'
                ? DEFAULT_OUTPUT_RATE
                : (options.outputSampleRate ?? DEFAULT_OUTPUT_RATE)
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
        const cutoff = 0.5 * Math.min(1, outputSampleRate / inputSampleRate) * 0.92
        this.sincStep = 2 * Math.PI * cutoff
        this.output = new Float32Array(chunkSize)

        // At 48, 32 and 16 kHz every output lies on a source sample.
        // Cache the entire filter for that phase. For fractional positions,
        // shift the same angles using sin(a-b) and cos(a-b) below.
        for (let i = 0; i < TAPS; i++) {
            const offset = i - LEFT
            const sin = Math.sin(this.sincStep * offset)
            const cos = Math.cos(WINDOW_STEP * offset)
            this.angles[i * 4] = sin
            this.angles[i * 4 + 1] = Math.cos(this.sincStep * offset)
            this.angles[i * 4 + 2] = cos
            this.angles[i * 4 + 3] = Math.sin(WINDOW_STEP * offset)
            this.weights[i] = (offset === 0 ? 1 : sin / (Math.PI * offset)) * (0.5 + 0.5 * cos)
            this.weightSum += this.weights[i]
        }
    }

    get inputRate(): number {
        return this.inputSampleRate
    }

    get outputRate(): number {
        return this.outputSampleRate
    }

    /** Add source-rate samples and return all complete output blocks. */
    push(samples: Float32Array): Float32Array[] {
        const blocks: Float32Array[] = []
        // Keep only one render quantum and the filter overlap, even when a
        // caller supplies a whole recording. Pad the edges once per take.
        for (let offset = 0; offset < samples.length; offset += INPUT_BLOCK) {
            const length = Math.min(INPUT_BLOCK, samples.length - offset)
            const at = this.totalInput - this.sourceStart
            for (let i = 0; i < length; i++) {
                const sample = samples[offset + i]
                this.source[at + i] = Number.isFinite(sample) ? Math.max(-1, Math.min(1, sample)) : 0
            }
            if (this.totalInput === 0) this.source.fill(this.source[LEFT], 0, LEFT)
            this.totalInput += length
            this.produce(blocks, this.totalInput - FILTER_HALF_WIDTH)
        }
        return blocks
    }

    /**
     * Flush the filter tail, padding its finite impulse response with the last
     * input sample. The resampler is reset and can be reused for another take.
     */
    flush(): Float32Array[] {
        const blocks: Float32Array[] = []
        if (this.totalInput > 0) {
            const end = this.totalInput - this.sourceStart
            this.source.fill(this.source[end - 1], end, end + FILTER_HALF_WIDTH)
            this.produce(blocks, this.totalInput)
            if (this.outputLength) blocks.push(this.output.slice(0, this.outputLength))
        }
        this.reset()
        return blocks
    }

    reset(): void {
        this.source.fill(0)
        this.sourceStart = -LEFT
        this.sourcePosition = 0
        this.totalInput = 0
        this.output.fill(0)
        this.outputLength = 0
    }

    private produce(blocks: Float32Array[], limit: number): void {
        while (this.sourcePosition < limit) {
            this.output[this.outputLength++] = this.sampleAt(this.sourcePosition)
            this.sourcePosition += this.sourcePerOutput

            if (this.outputLength === this.chunkSize) {
                blocks.push(this.output)
                this.output = new Float32Array(this.chunkSize)
                this.outputLength = 0
            }
        }

        // Keep the left edge of the next kernel and all newer samples.
        const keepFrom = Math.min(this.totalInput, Math.floor(this.sourcePosition) - LEFT)
        if (keepFrom > this.sourceStart) {
            this.source.copyWithin(0, keepFrom - this.sourceStart, this.totalInput - this.sourceStart)
            this.sourceStart = keepFrom
        }
    }

    private sampleAt(position: number): number {
        const center = Math.floor(position)
        const fraction = position - center
        const first = center - this.sourceStart - LEFT
        let weighted = 0
        let weightTotal = this.weightSum

        if (fraction === 0) {
            for (let i = 0; i < TAPS; i++) {
                weighted += this.source[first + i] * this.weights[i]
            }
        } else {
            const sin = Math.sin(this.sincStep * fraction)
            const cos = Math.cos(this.sincStep * fraction)
            const windowSin = Math.sin(WINDOW_STEP * fraction)
            const windowCos = Math.cos(WINDOW_STEP * fraction)
            const angles = this.angles
            weightTotal = 0
            for (let i = 0; i < TAPS; i++) {
                const distance = i - LEFT - fraction
                const j = i * 4
                const sinc =
                    Math.abs(distance) < 1e-8
                        ? 1
                        : (angles[j] * cos - angles[j + 1] * sin) / (Math.PI * distance)
                const window = 0.5 + 0.5 * (angles[j + 2] * windowCos + angles[j + 3] * windowSin)
                const weight = sinc * window
                weighted += this.source[first + i] * weight
                weightTotal += weight
            }
        }
        if (Math.abs(weightTotal) < 1e-8) return 0
        return Math.max(-1, Math.min(1, weighted / weightTotal))
    }
}
