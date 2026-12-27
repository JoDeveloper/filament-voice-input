/**
 * Conservative, local Arabic post-processing.
 *
 * TinyASR returns plain Unicode text. This processor deliberately does not
 * remove diacritics, rewrite names, or infer punctuation from pauses. Every
 * transformation is opt-in or limited to whitespace and Unicode NFC so that
 * financial values and proper nouns remain intact.
 */

export interface VoiceDictionary {
    [recognized: string]: string
}

import type { VoiceOptions as PackageVoiceOptions } from '../types.js'

export interface VoiceOptions extends Partial<PackageVoiceOptions> {
    autoPunctuation?: boolean
    normalizeArabic?: boolean
    normalizeNumbers?: boolean
    voiceCommands?: boolean
    dictionary?: VoiceDictionary
    commandPrefix?: string
}

const SPOKEN_PUNCTUATION: Record<string, string> = {
    فاصلة: '،',
    نقطة: '.',
    'علامة استفهام': '؟',
    'علامة تعجب': '!',
    نقطتين: ':',
    'سطر جديد': '\n',
    'فقرة جديدة': '\n\n',
    'فتح قوس': '(',
    'إغلاق قوس': ')',
}

const ARABIC_DIGITS: Record<string, string> = {
    '٠': '0',
    '١': '1',
    '٢': '2',
    '٣': '3',
    '٤': '4',
    '٥': '5',
    '٦': '6',
    '٧': '7',
    '٨': '8',
    '٩': '9',
    '۰': '0',
    '۱': '1',
    '۲': '2',
    '۳': '3',
    '۴': '4',
    '۵': '5',
    '۶': '6',
    '۷': '7',
    '۸': '8',
    '۹': '9',
}

const WESTERN_DIGITS: Record<string, string> = Object.fromEntries(
    Object.entries(ARABIC_DIGITS)
        .filter(([key]) => key <= '٩')
        .map(([key, value]) => [value, key]),
)

const WORD_CHARACTER = '[\\p{L}\\p{M}\\p{N}_]'

function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function replaceDigits(value: string, style: 'arabic' | 'western' = 'western'): string {
    if (style === 'arabic') return value.replace(/[0-9]/g, (digit) => WESTERN_DIGITS[digit] ?? digit)
    return value.replace(/[٠-٩۰-۹]/g, (digit) => ARABIC_DIGITS[digit] ?? digit)
}

function normalizeWhitespace(value: string): string {
    // Preserve intentional line breaks while removing layout whitespace and
    // limiting accidental blank lines produced by microphone commands.
    return value
        .replace(/\r\n?/g, '\n')
        .replace(/[\u0000\uFEFF\u00A0\t ]+/g, ' ')
        .split('\n')
        .map((line) => line.trim())
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
}

function normalizePunctuationSpacing(value: string): string {
    // Arabic punctuation is kept exactly as returned by the engine. Only
    // surrounding whitespace is normalized. The period is intentionally
    // omitted here because it can be part of a decimal number or abbreviation.
    let result = value
        .replace(/\s+([،؛؟!])/gu, '$1')
        .replace(/([،؛؟!])(?=\S)/gu, '$1 ')
        .replace(/ +\n/g, '\n')
        .replace(/\n +/g, '\n')

    // Keep URLs, times and decimal-like identifiers intact while making prose
    // colons readable. A colon before a slash is always URL/path syntax.
    result = result.replace(/\s*:\s*/gu, (match, offset: number, whole: string) => {
        const previous = whole[offset - 1] ?? ''
        const next = whole[offset + match.length] ?? ''
        if (next === '/' || previous === '/' || (/\p{N}/u.test(previous) && /\p{N}/u.test(next))) return match
        return ': '
    })
    return result
}

function applyDictionary(value: string, dictionary: VoiceDictionary): string {
    const keys = Object.keys(dictionary)
        .filter(
            (key) => key.trim() && typeof dictionary[key] === 'string' && !/\p{N}/u.test(key + dictionary[key]),
        )
        .sort((left, right) => right.length - left.length)
    if (!keys.length) return value
    // One pass prevents a second dictionary entry from rewriting the output of the first.
    const pattern = new RegExp(
        '(?<!' + WORD_CHARACTER + ')(?:' + keys.map(escapeRegExp).join('|') + ')(?!' + WORD_CHARACTER + ')',
        'gu',
    )
    return value.replace(pattern, (match) => dictionary[match])
}

function applyCommands(value: string, commandPrefix?: string): string {
    let result = value

    for (const [spoken, punctuation] of Object.entries(SPOKEN_PUNCTUATION).sort(
        ([left], [right]) => right.length - left.length,
    )) {
        const escaped = escapeRegExp(spoken)
        // A configured prefix makes command interpretation unambiguous. The
        // prefix is consumed and is never inserted into the resulting field.
        const prefix = commandPrefix ? escapeRegExp(commandPrefix) + '\\s+' : ''
        const pattern = new RegExp(`(?<!${WORD_CHARACTER})${prefix}${escaped}(?!${WORD_CHARACTER})`, 'gu')
        result = result.replace(pattern, punctuation)
    }

    return result
        .replace(/ +([،.؟!:)])/gu, '$1')
        .replace(/\( +/gu, '(')
        .replace(/ *\n */gu, '\n')
        .trim()
}

export class ArabicTextProcessor {
    static process(text: string, options: VoiceOptions = {}): string {
        let result = String(text ?? '')

        const normalizeArabic = options.normalizeArabic ?? options.arabicNormalization ?? true
        const voiceCommands = options.voiceCommands ?? options.commands ?? false

        if (normalizeArabic) {
            // NFC joins canonically equivalent Arabic combining sequences but
            // leaves letters, diacritics and compatibility forms untouched.
            result = result.normalize('NFC')
        }

        result = normalizeArabic ? normalizeWhitespace(result) : result.replace(/\r\n?/g, '\n')

        if (options.normalizeNumbers) {
            result = replaceDigits(result, options.numberStyle ?? 'western')
        }

        if (options.dictionary && Object.keys(options.dictionary).length > 0) {
            result = applyDictionary(result, options.dictionary)
        }

        if (voiceCommands) {
            result = applyCommands(result, options.commandPrefix)
        }

        if (normalizeArabic || options.autoPunctuation) {
            result = normalizePunctuationSpacing(result)
        }

        // Only complete an unpunctuated Arabic phrase, never a number, URL or identifier.
        if (
            options.autoPunctuation &&
            /[\p{Script=Arabic}].*\s\p{L}[\p{L}\p{M}]*$/u.test(result) &&
            /[\p{Script=Arabic}]$/u.test(result) &&
            !/\p{N}$/u.test(result)
        )
            result += '.'
        return result
    }

    static readonly spokenPunctuation = { ...SPOKEN_PUNCTUATION }
}

export default ArabicTextProcessor
