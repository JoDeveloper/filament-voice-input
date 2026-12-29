import type { Language, Reading } from '../voice-to-form/bilingual';
type Detector = (samples: Float32Array) => Promise<Language | undefined>;
type Decoder = (language: Language, samples: Float32Array) => Promise<string>;
export declare function combineDictation(readings: Record<Language, Reading>, preferred: Language, audio: Float32Array, detect: Detector, decode: Decoder): Promise<Reading | {
    text: string;
    originalText: string | undefined;
}>;
export {};
