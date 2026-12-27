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
/** Synchronous C ABI bridge. Run only in a dedicated worker or the offline benchmark. */
export declare class TinyAsrRuntime {
    private readonly api;
    private model;
    private session;
    constructor(wasm: Uint8Array<ArrayBuffer>, model: Uint8Array, vad: Uint8Array);
    private withBytes;
    get memoryBytes(): number;
    start(language: string): void;
    private events;
    push(samples: Float32Array): RecognitionEvent[];
    finish(): RecognitionEvent[];
    cancel(): void;
    dispose(): void;
}
