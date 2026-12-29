import type { Language, Reading } from '../voice-to-form/bilingual';
import type { Word } from './TinyAsrRuntime';
export declare const RATE = 16000;
export type Span = {
    start: number;
    end: number;
};
export type TimedWord = Word & Span;
export declare function connector(text: string): boolean;
/** Prefer pauses, then refine word timings where speech runs together. */
export declare function boundaries(audio: Float32Array, words: readonly TimedWord[], primary: Language, alternative: Reading): {
    cuts: number[];
    links: Set<number>;
    omissions: Set<number>;
    voicedUntil: number;
};
export declare function protectedWords(words: readonly Word[]): boolean;
