import type { Language, Reading } from '../voice-to-form/bilingual';
import type { TinyAsrEngine } from './TinyAsrEngine';
export type SpeechDecoder = {
    detect: (samples: Float32Array) => Promise<Language | undefined>;
    decode: (language: Language, samples: Float32Array) => Promise<string>;
};
type Combine = (readings: Record<Language, Reading>, audio: Float32Array, decoder: SpeechDecoder) => Promise<{
    text: string;
}>;
/** One job at a time, independent of the microphone queue. Stop always uses fresh readings. */
export declare class BilingualPreview {
    private engines;
    private preferred;
    private combine;
    private emit;
    private signal;
    private busy;
    private disposed;
    private dirty;
    private next;
    private revisit;
    private offset;
    private prefix;
    private last;
    private holdUntil;
    private snapshot?;
    private detections;
    private sections;
    constructor(engines: Record<Language, Pick<TinyAsrEngine, 'previewWords' | 'detect' | 'decodeSection'>>, preferred: Language, combine: Combine, emit: (text: string) => void, signal: AbortSignal);
    changed(): void;
    update(audio: Float32Array, length: number): void;
    private cached;
    dispose(): void;
}
export {};
