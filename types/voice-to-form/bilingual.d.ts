import type { Word } from '../engines/TinyAsrRuntime';
import { type VoiceField } from './parser';
export type Language = 'ar' | 'en';
export type Reading = {
    words: readonly Word[];
    text: string;
    originalText?: string;
};
type Section = {
    start: number;
    end: number;
    language: Language;
    empty: boolean;
};
/** Align labels by microphone time. Each decoder's other-language phonetics stay out of the draft. */
export declare function combineReadings(readings: Record<Language, Reading>, fields: VoiceField[], preferred: Language, duration: number, transcribe: (section: Section) => Promise<string | undefined>): Promise<Reading | {
    text: string;
    originalText: string | undefined;
}>;
export {};
