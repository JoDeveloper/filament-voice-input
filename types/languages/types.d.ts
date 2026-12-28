import type { VoiceOptions as PackageVoiceOptions } from '../types.js';
export type VoiceDictionary = Record<string, string>;
/** Options shared by language-specific transcript post-processors. */
export interface LanguageTextProcessorOptions extends Partial<PackageVoiceOptions> {
    normalizeArabic?: boolean;
    normalizePunctuation?: boolean;
    voiceCommands?: boolean;
}
