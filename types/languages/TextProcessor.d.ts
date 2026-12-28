import type { LanguageTextProcessorOptions } from './types.js';
export type { LanguageTextProcessorOptions, VoiceDictionary } from './types.js';
export { EnglishNumericReview } from '../english/EnglishNumericReview.js';
export { EnglishTextProcessor } from '../english/EnglishTextProcessor.js';
/** Normalizes BCP-47-ish language tags used by model and form options. */
export declare function normalizeLanguage(language?: string): string;
export declare function isArabicLanguage(language?: string): boolean;
export declare function isEnglishLanguage(language?: string): boolean;
/** Routes transcript post-processing without changing the established Arabic path. */
export declare function processTranscript(raw: string, options?: LanguageTextProcessorOptions): string;
/** Uses the Arabic review analyzer for Arabic and the English analyzer elsewhere. */
export declare function requiresNumericReview(raw: string, processed?: string, language?: string): boolean;
export default processTranscript;
