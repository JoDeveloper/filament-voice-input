/**
 * Conservative, local Arabic post-processing.
 *
 * TinyASR returns plain Unicode text. This processor deliberately does not
 * remove diacritics, rewrite names, or infer punctuation from pauses. Every
 * transformation is opt-in or limited to whitespace and Unicode NFC so that
 * financial values and proper nouns remain intact.
 */
export interface VoiceDictionary {
    [recognized: string]: string;
}
import type { VoiceOptions as PackageVoiceOptions } from '../types.js';
export interface VoiceOptions extends Partial<PackageVoiceOptions> {
    autoPunctuation?: boolean;
    normalizeArabic?: boolean;
    normalizeNumbers?: boolean;
    voiceCommands?: boolean;
    dictionary?: VoiceDictionary;
    commandPrefix?: string;
}
export declare class ArabicTextProcessor {
    static process(text: string, options?: VoiceOptions): string;
    static readonly spokenPunctuation: {
        [x: string]: string;
    };
}
export default ArabicTextProcessor;
