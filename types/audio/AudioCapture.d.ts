export type AudioCaptureState = 'idle' | 'starting' | 'recording' | 'paused' | 'stopping';
export type AudioCaptureErrorCode = 'aborted' | 'insecureContext' | 'unsupported' | 'permissionDenied' | 'microphoneUnavailable' | 'microphoneInUse' | 'workletUnavailable' | 'audioBackpressure' | 'deviceDisconnected' | 'captureFailed';
export declare class AudioCaptureError extends Error {
    readonly code: AudioCaptureErrorCode;
    readonly cause?: unknown;
    constructor(code: AudioCaptureErrorCode, message: string, cause?: unknown);
}
export interface AudioCaptureOptions {
    workletUrl: string;
    signal: AbortSignal;
    onAudio: (samples: Float32Array) => Promise<void>;
    onLevel: (rms: number) => void;
    onError: (error: Error) => void;
    noiseSuppression: boolean;
    echoCancellation: boolean;
    autoGainControl: boolean;
    silenceTimeout: number;
    onSilence: () => void;
}
/** Owns the microphone and worklet lifecycle for one browser-tab session. */
export declare class AudioCapture {
    private state;
    private options?;
    private stream?;
    private context?;
    private source?;
    private worklet?;
    private sink?;
    private queue;
    private processingTask?;
    private cleanupTask?;
    private stoppedResolver?;
    private vad?;
    private silenceNotified;
    private overflowNotified;
    private discarding;
    private generation;
    private abortSignal?;
    private abortHandler?;
    get status(): AudioCaptureState;
    get queuedChunks(): number;
    start(options: AudioCaptureOptions): Promise<void>;
    pause(): void;
    resume(): void;
    stop(): Promise<void>;
    cancel(): Promise<void>;
    private finalize;
    private performFinalize;
    private teardown;
    private handleMessage;
    private processQueue;
    private processQueueContents;
    private finishProcessing;
    private drainQueue;
    private stopTracks;
    private handleTrackEnded;
    private handleProcessorError;
    private handleContextStateChange;
    private notifyError;
    private assertSupported;
    private isInsecureContext;
    private isIdle;
    private throwIfNotCurrent;
    private toCaptureError;
    private calculateRms;
}
