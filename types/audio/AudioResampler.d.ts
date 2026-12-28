/**
 * Streaming mono resampler for microphone input.
 *
 * TinyASR consumes 16 kHz, mono, normalized Float32 PCM. A browser's
 * AudioContext is free to run at 44.1, 48, or another native device rate, so
 * the resampler keeps a small window of source samples and applies a
 * windowed-sinc low-pass filter before emitting 640-sample blocks.
 */
export interface AudioResamplerOptions {
    inputSampleRate: number;
    outputSampleRate?: number;
    chunkSize?: number;
}
export declare class AudioResampler {
    private readonly inputSampleRate;
    private readonly outputSampleRate;
    private readonly chunkSize;
    private readonly sourcePerOutput;
    private readonly sincStep;
    private readonly weights;
    private readonly angles;
    private weightSum;
    private readonly source;
    private sourceStart;
    private sourcePosition;
    private totalInput;
    private output;
    private outputLength;
    constructor(options: AudioResamplerOptions | number);
    get inputRate(): number;
    get outputRate(): number;
    /** Add source-rate samples and return all complete output blocks. */
    push(samples: Float32Array): Float32Array[];
    /**
     * Flush the filter tail, padding its finite impulse response with the last
     * input sample. The resampler is reset and can be reused for another take.
     */
    flush(): Float32Array[];
    reset(): void;
    private produce;
    private sampleAt;
}
