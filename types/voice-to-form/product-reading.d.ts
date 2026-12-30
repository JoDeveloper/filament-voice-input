import type { SpeechDecoder } from '../engines/BilingualPreview';
import type { Language, Reading } from './bilingual';
import { type VoiceField } from './parser';
/** Keep a complete product reading intact across preview and Stop, regardless of the UI language. */
export declare function productReading(readings: Record<Language, Reading>, fields: VoiceField[], preferred: Language, audio: Float32Array, decoder: SpeechDecoder, preview?: boolean): Promise<Reading | {
    text: string;
    originalText: string;
} | {
    text: string;
    originalText?: undefined;
} | undefined>;
