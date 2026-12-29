export interface Asset {
    file: string;
    bytes: number;
    sha256: string;
}
export interface Model {
    version: string;
    languages: string[];
    model: Asset;
    vad: Asset;
    lid?: Asset;
}
export interface Manifest {
    revision: string;
    models: Record<string, Model>;
    assets: Record<'wasm' | 'worker' | 'worklet' | 'js' | 'css', Asset> & {
        wasmRelaxed?: Asset;
    };
}
export interface VoiceConfig {
    icons?: Record<string, string | null>;
    baseUrl: string;
    manifest: Manifest;
    messages: Record<string, string>;
    locale: string;
    defaults?: VoiceOptions;
}
export type InsertMode = 'cursor' | 'append' | 'prepend' | 'replace' | 'replaceSelection' | 'newLine';
export interface VoiceOptions {
    arabicFieldHints?: string[];
    language: string;
    languages: string[];
    engine: string;
    offline: boolean;
    autoPunctuation: boolean;
    arabicNormalization: boolean;
    normalizeNumbers: boolean;
    numberStyle: 'arabic' | 'western' | 'persian';
    commands: boolean;
    commandPrefix: string;
    dictionary: Record<string, string>;
    insertMode: InsertMode;
    maxDuration: number;
    autoStopSilence: number;
    showTimer: boolean;
    showWaveform: boolean;
    reviewBeforeInsert: boolean;
    confirmBeforeReplace: boolean;
    iconSvg?: string;
    color: string;
    tooltip?: string;
    shortcut?: string;
    debug: boolean;
    noiseSuppression: boolean;
    echoCancellation: boolean;
    autoGainControl: boolean;
    idleTimeout: number;
    privacyMode: boolean;
    preload: boolean;
}
export interface EngineOptions {
    arabicFieldHints?: string[];
    signal: AbortSignal;
    cache: boolean;
    onProgress: (loaded: number, total: number) => void;
    onPartial: (text: string) => void;
}
export interface SpeechEngine {
    readonly workletUrl: string;
    initialize(options: EngineOptions): Promise<void>;
    loadModel(language: string): Promise<void>;
    start(): Promise<void>;
    acceptAudio(samples: Float32Array): Promise<void>;
    stop(): Promise<{
        text: string;
        originalText?: string;
    }>;
    cancel(): Promise<void>;
    dispose(): Promise<void>;
}
export interface Word {
    text: string;
    join?: boolean;
}
export type RecognitionEvent = {
    type: 'eou';
    at: number;
    p: number;
} | {
    type: 'commit' | 'replace';
    words: Word[];
} | {
    type: 'partial';
    open: Word[];
    tail: Word[];
};
