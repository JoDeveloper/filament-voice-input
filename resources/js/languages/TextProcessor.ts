import { ArabicTextProcessor } from '../arabic/ArabicTextProcessor.js'
import { NumericReview } from '../arabic/NumericReview.js'
import { EnglishNumericReview } from '../english/EnglishNumericReview.js'
import { EnglishTextProcessor } from '../english/EnglishTextProcessor.js'
import type { LanguageTextProcessorOptions } from './types.js'

export type { LanguageTextProcessorOptions, VoiceDictionary } from './types.js'
export { EnglishNumericReview } from '../english/EnglishNumericReview.js'
export { EnglishTextProcessor } from '../english/EnglishTextProcessor.js'

/** Normalizes BCP-47-ish language tags used by model and form options. */
export function normalizeLanguage(language?: string): string {
    const value = String(language ?? 'ar')
        .trim()
        .replaceAll('_', '-')
        .toLowerCase()

    return value || 'ar'
}

export function isArabicLanguage(language?: string): boolean {
    const tag = normalizeLanguage(language)
    return tag === 'ar' || tag.startsWith('ar-')
}

export function isEnglishLanguage(language?: string): boolean {
    const tag = normalizeLanguage(language)
    return tag === 'en' || tag.startsWith('en-')
}

/** Routes transcript post-processing without changing the established Arabic path. */
export function processTranscript(raw: string, options: LanguageTextProcessorOptions = {}): string {
    if (isArabicLanguage(options.language)) return ArabicTextProcessor.process(raw, options)
    if (isEnglishLanguage(options.language)) return EnglishTextProcessor.process(raw, options)

    return EnglishTextProcessor.process(raw, {
        ...options,
        autoPunctuation: false,
        commands: false,
        voiceCommands: false,
        normalizePunctuation: false,
    })
}

/** Uses the Arabic review analyzer for Arabic and the English analyzer elsewhere. */
export function requiresNumericReview(raw: string, processed?: string, language?: string): boolean {
    if (isArabicLanguage(language)) return NumericReview.requiresReview(raw, processed ?? raw)

    return EnglishNumericReview.requiresReview(raw, processed ?? raw)
}

export default processTranscript
