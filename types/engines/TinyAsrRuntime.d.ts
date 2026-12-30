export interface Word {
    text: string;
    join?: boolean;
    start?: number;
    end?: number;
    originalText?: string;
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
/** Keep only recent PCM. Times on committed words are absolute, in seconds. */
export declare class IdentifierWindow {
    private readonly ring;
    private total;
    private remaining;
    append(samples: Float32Array): void;
    reset(): void;
    inspect(words: Word[], decode: (audio: Float32Array) => string): void;
    private inspectWord;
}
export declare function arabicFieldContext(hints?: readonly string[]): string;
/** Synchronous C ABI bridge. Run only in a dedicated worker or the offline benchmark. */
export declare class TinyAsrRuntime {
    private readonly api;
    private model;
    private detector;
    private readonly languages;
    private session;
    private recent?;
    private language;
    private readonly encoder;
    private readonly decoder;
    constructor(wasm: Uint8Array<ArrayBuffer>, model: Uint8Array, vad: Uint8Array, lid?: Uint8Array);
    private withBytes;
    get memoryBytes(): number;
    start(language: string, arabicFieldHints?: readonly string[], numericForm?: boolean): void;
    private read;
    private withAudio;
    /** Compare only the two installed languages. Short names often have low absolute scores. */
    detect(samples: Float32Array): 'ar' | 'en' | undefined;
    decodeSection(samples: Float32Array, language: string): string;
    private decodeShortPhrase;
    private events;
    push(samples: Float32Array): RecognitionEvent[];
    finish(): RecognitionEvent[];
    cancel(): void;
    dispose(): void;
}
