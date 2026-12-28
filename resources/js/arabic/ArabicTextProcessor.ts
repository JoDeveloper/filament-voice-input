/** Conservative, local Arabic post-processing. */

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

const WESTERN_TO_ARABIC: Record<string, string> = Object.fromEntries(
    [...'0123456789'].map((digit, index) => [digit, [...'٠١٢٣٤٥٦٧٨٩'][index]]),
)
const WESTERN_TO_PERSIAN: Record<string, string> = Object.fromEntries(
    [...'0123456789'].map((digit, index) => [digit, [...'۰۱۲۳۴۵۶۷۸۹'][index]]),
)
const DIGITS = '0-9٠-٩۰-۹'
const WORD_CHARACTER = '[\\p{L}\\p{M}\\p{N}_]'

function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function replaceDigits(value: string, style: 'arabic' | 'western' | 'persian' = 'western'): string {
    if (style === 'arabic') {
        return value.replace(
            /[0-9۰-۹]/g,
            (digit) => WESTERN_TO_ARABIC[ARABIC_DIGITS[digit] ?? digit] ?? digit,
        )
    }
    if (style === 'persian') {
        return value.replace(
            /[0-9٠-٩]/g,
            (digit) => WESTERN_TO_PERSIAN[ARABIC_DIGITS[digit] ?? digit] ?? digit,
        )
    }
    return value.replace(/[٠-٩۰-۹]/g, (digit) => ARABIC_DIGITS[digit] ?? digit)
}

function normalizeWhitespace(value: string): string {
    return value
        .replace(/\r\n?/g, '\n')
        .replace(/[\u0000\uFEFF\u00A0\t ]+/g, ' ')
        .split('\n')
        .map((line) => line.trim())
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
}

interface ProtectedText {
    text: string
    restore(value: string): string
}

/** Keeps machine-readable fragments byte-for-byte stable while prose changes. */
function protectSensitive(value: string): ProtectedText {
    const saved = new Map<string, string>()
    const pattern = new RegExp(
        [
            '[\uE000\uE001]',
            `(?:SAR|USD|EUR|ريال|دولار|درهم|دينار|جنيه|﷼|[$€£])\\s*[${DIGITS}]+(?:[.,٫٬][${DIGITS}]+)*`,
            `(?<![\\p{L}\\p{N}_])[\\p{L}\\p{M}]+[-_][${DIGITS}]+(?![\\p{L}\\p{N}_])`,
            '(?:https?|ftp):\\/\\/[^\\s<>"\'()\\[\\]{}]+',
            'www\\.[^\\s<>"\'()\\[\\]{}]+',
            '[A-Z0-9._%+\\-]+@[A-Z0-9.\\-]+\\.[A-Z]{2,}',
            `(?<![\\p{L}\\p{N}_])[${DIGITS}]+(?:[.,:/٫٬][${DIGITS}]+)+(?![\\p{L}\\p{N}_])`,
            `(?<![\\p{L}\\p{N}_])[${DIGITS}]+(?=\\s*(?:ر\\.?س|ريال|SAR|USD|EUR|دولار|درهم|دينار|جنيه|﷼|[$€£]))`,
            `(?<![\\p{L}\\p{N}_])(?:(?=[A-Za-z0-9٠-٩۰-۹]*[A-Za-z])(?=[A-Za-z0-9٠-٩۰-۹]*[${DIGITS}])[A-Za-z0-9٠-٩۰-۹]+|[A-Za-z0-9٠-٩۰-۹]+(?:[_-][A-Za-z0-9٠-٩۰-۹]+)+)(?![\\p{L}\\p{N}_])`,
        ].join('|'),
        'giu',
    )

    const text = value.replace(pattern, (match) => {
        // Reserve the delimiters themselves too, so user input cannot collide
        // with a generated token. Its private-use index survives digit styling.
        const index = saved.size
            .toString(16)
            .replace(/[0-9a-f]/g, (digit) => String.fromCharCode(0xe100 + Number.parseInt(digit, 16)))
        const token = '\uE000' + index + '\uE001'
        saved.set(token, match)
        return token
    })

    return {
        text,
        restore(processed: string): string {
            return processed.replace(/\uE000[\uE100-\uE10F]+\uE001/gu, (token) => saved.get(token) ?? token)
        },
    }
}

function normalizePunctuationSpacing(value: string): string {
    let result = value
        .replace(/[ \t]+([،؛؟!,.])/gu, '$1')
        .replace(/([،؛؟!,.])(?=[^\s\n)\]}])/gu, '$1 ')
        .replace(/ +\n/gu, '\n')
        .replace(/\n +/gu, '\n')

    result = result.replace(/\s*:\s*/gu, (match, offset: number, whole: string) => {
        const previous = whole[offset - 1] ?? ''
        const next = whole[offset + match.length] ?? ''
        if (next === '/' || previous === '/' || (/\p{N}/u.test(previous) && /\p{N}/u.test(next))) return ':'
        return ': '
    })
    return result.replace(/\(\s+/gu, '(').replace(/\s+\)/gu, ')')
}

function contextualPattern(key: string): string {
    return [...key.normalize('NFC')]
        .filter((character) => !/\p{M}/u.test(character))
        .map((character) => {
            if (/\p{Script=Arabic}/u.test(character)) return `${escapeRegExp(character)}[\\p{M}]*`
            if (/\s/u.test(character)) return '\\s+'
            return escapeRegExp(character)
        })
        .join('')
}

function preserveVocalization(match: string, replacement: string): string {
    if (/\p{M}/u.test(replacement) || !/\p{M}/u.test(match)) return replacement
    const marks: string[] = []
    let base = -1
    for (const character of match) {
        if (/\p{M}/u.test(character)) marks[base] = `${marks[base] ?? ''}${character}`
        else base++
    }
    let output = ''
    base = -1
    for (const character of replacement) {
        output += character
        if (!/\p{M}/u.test(character)) {
            base++
            output += marks[base] ?? ''
        }
    }
    return output
}

function applyDictionary(value: string, dictionary: VoiceDictionary): string {
    const entries = Object.entries(dictionary)
        .filter(
            ([key, replacement]) =>
                key.trim() && typeof replacement === 'string' && !/\p{N}/u.test(key + replacement),
        )
        .sort(([left], [right]) => [...right].length - [...left].length)
        .map(([key, replacement]) => ({ pattern: contextualPattern(key), replacement }))
        .filter((entry) => entry.pattern)
    if (!entries.length) return value

    const pattern = new RegExp(
        `(?<!${WORD_CHARACTER})(?:${entries.map((entry) => `(${entry.pattern})`).join('|')})(?!${WORD_CHARACTER})`,
        'gu',
    )
    return value.replace(pattern, (...args: unknown[]) => {
        const groups = args.slice(1, entries.length + 1) as Array<string | undefined>
        const index = groups.findIndex(Boolean)
        return index >= 0
            ? preserveVocalization(String(args[0]), entries[index].replacement)
            : String(args[0])
    })
}

function applyCommands(value: string, commandPrefix?: string): string {
    let result = value
    for (const [spoken, punctuation] of Object.entries(SPOKEN_PUNCTUATION).sort(
        ([left], [right]) => right.length - left.length,
    )) {
        const prefix = commandPrefix ? `${escapeRegExp(commandPrefix)}\\s+` : ''
        const pattern = new RegExp(
            `(?<!${WORD_CHARACTER})${prefix}${escapeRegExp(spoken)}(?!${WORD_CHARACTER})`,
            'gu',
        )
        result = result.replace(pattern, punctuation)
    }
    return result
        .replace(/[ \t]+([،.؟!:)])/gu, '$1')
        .replace(/\( +/gu, '(')
        .replace(/ *\n */gu, '\n')
        .trim()
}

export class ArabicTextProcessor {
    static process(text: string, options: VoiceOptions = {}): string {
        let result = String(text ?? '')
        const normalizeArabic = options.normalizeArabic ?? options.arabicNormalization ?? true
        const voiceCommands = options.voiceCommands ?? options.commands ?? false

        if (normalizeArabic) result = result.normalize('NFC')
        result = normalizeArabic ? normalizeWhitespace(result) : result.replace(/\r\n?/g, '\n')

        const protectedText = protectSensitive(result)
        result = protectedText.text

        if (options.normalizeNumbers) result = replaceDigits(result, options.numberStyle ?? 'western')
        if (options.dictionary && Object.keys(options.dictionary).length > 0)
            result = applyDictionary(result, options.dictionary)
        if (voiceCommands) result = applyCommands(result, options.commandPrefix)
        if (normalizeArabic || options.autoPunctuation) result = normalizePunctuationSpacing(result)

        result = protectedText.restore(result)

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
