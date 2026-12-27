export interface VoiceActivityDetectorOptions {
    sampleRate?: number;
    threshold?: number;
    silenceTimeout?: number;
}
export interface VoiceActivityResult {
    rms: number;
    speaking: boolean;
    silentSeconds: number;
    timedOut: boolean;
}
/** A conservative local energy detector used only for optional auto-stop. */
export declare class VoiceActivityDetector {
    private readonly sampleRate;
    private readonly threshold;
    private readonly silenceTimeout;
    private silentSeconds;
    private timedOut;
    constructor(options?: VoiceActivityDetectorOptions);
    process(samples: Float32Array): VoiceActivityResult;
    update(rms: number, durationSeconds: number): VoiceActivityResult;
    reset(): void;
    get isTimedOut(): boolean;
}
