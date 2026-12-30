import type { ModelManager } from '../models/ModelManager';
import type { EngineOptions, SpeechEngine } from '../types';
import type { Word } from './TinyAsrRuntime';
type AssetBuffers = Record<'wasm' | 'worker' | 'worklet' | 'model' | 'vad', ArrayBuffer> & {
    lid?: ArrayBuffer;
};
interface ModelManagerLike {
    resolve(language: string): {
        id: string;
        language: string;
        model: unknown;
    };
    load(language: string, options: {
        cache: boolean;
        signal: AbortSignal;
        onProgress: (loaded: number, total: number) => void;
        force?: boolean;
    }): Promise<AssetBuffers>;
}
/**
 * TinyASR's browser boundary. The recognizer itself lives in a worker so a
 * model load or decode cannot block Filament's main thread.
 */
export declare class TinyAsrEngine implements SpeechEngine {
    private readonly manager;
    private readonly transcript;
    private worker;
    private workerUrl;
    private _workletUrl;
    private pending;
    private nextRequestId;
    private workerGeneration;
    private initialized;
    private disposed;
    private active;
    private loadingModel;
    private language;
    private options;
    private loadAbort;
    /** Invalidates an older load if a caller changes language while it is pending. */
    private loadGeneration;
    private loadedModelKey;
    private loadedCache;
    constructor(manager: ModelManager | ModelManagerLike);
    get workletUrl(): string;
    get transcriptText(): string;
    get previewWords(): readonly Word[];
    get finalTranscript(): string;
    initialize(options: EngineOptions): Promise<void>;
    loadModel(language: string): Promise<void>;
    start(numericForm?: boolean): Promise<void>;
    acceptAudio(samples: Float32Array): Promise<void>;
    stop(): Promise<{
        text: string;
        originalText?: string;
    }>;
    stopWithWords(): Promise<{
        text: string;
        originalText?: string;
        words: readonly Word[];
    }>;
    detect(samples: Float32Array): Promise<"ar" | "en" | undefined>;
    decodeSection(samples: Float32Array): Promise<string>;
    cancel(): Promise<void>;
    dispose(): Promise<void>;
    private applyEvents;
    private rebuildWorker;
    private disposeWorker;
    private request;
    private handleWorkerMessage;
    private failWorker;
    private rejectPending;
}
export {};
