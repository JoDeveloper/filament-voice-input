/** Conservative, local English post-processing. */

import type { LanguageTextProcessorOptions, VoiceDictionary } from '../languages/types.js'

const WORD_CHARACTER = '[\\p{L}\\p{M}\\p{N}_]'
const DIGITS = '0-9٠-٩۰-۹'
const DEFAULT_COMMAND_PREFIXES = ['command', 'أمر']

const SPOKEN_PUNCTUATION: Record<string, string> = {
    comma: ',',
    period: '.',
    'full stop': '.',
    'question mark': '?',
    'exclamation mark': '!',
    colon: ':',
    semicolon: ';',
    'new line': '\n',
    'new paragraph': '\n\n',
    'open parenthesis': '(',
    'close parenthesis': ')',
}

function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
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

/** Keeps URLs, addresses, dates, amounts and mixed identifiers byte-for-byte stable. */
function protectSensitive(value: string): ProtectedText {
    const saved = new Map<string, string>()
    const pattern = new RegExp(
        [
            '[\\uE000\\uE001][A-Za-z0-9]+[\\uE001]',
            `(?:https?|ftp):\\/\\/[^\\s<>"'()\\[\\]{}]+`,
            'www\\.[^\\s<>"\'()\\[\\]{}]+',
            '[A-Z0-9._%+\\-]+@[A-Z0-9.\\-]+\\.[A-Z]{2,}',
            `(?<![\\p{L}\\p{N}_])(?:USD|EUR|GBP|CAD|AUD|SAR|AED|OMR|QAR|BHD|KWD|INR|dollars?|euros?|pounds?|riyals?|dirhams?|[$€£¥])\\s*[${DIGITS}]+(?:[.,][${DIGITS}]+)*(?![\\p{L}\\p{N}_])`,
            `(?<![\\p{L}\\p{N}_])[${DIGITS}]+(?:[.,:/-][${DIGITS}]+)+(?![\\p{L}\\p{N}_])`,
            `(?<![\\p{L}\\p{N}_])(?:[A-Za-z][A-Za-z0-9]*(?:[-_][A-Za-z0-9]+)+|[A-Za-z]+[${DIGITS}][A-Za-z0-9${DIGITS}]*|[${DIGITS}]+[A-Za-z][A-Za-z0-9${DIGITS}]*)(?![\\p{L}\\p{N}_])`,
        ].join('|'),
        'giu',
    )

    const text = value.replace(pattern, (match) => {
        const token = `\uE000${saved.size.toString(36)}\uE001`
        saved.set(token, match)
        return token
    })

    return {
        text,
        restore(processed: string): string {
            return processed.replace(/\uE000[A-Za-z0-9]+\uE001/gu, (token) => saved.get(token) ?? token)
        },
    }
}

function normalizePunctuationSpacing(value: string): string {
    // Let the decoder keep periods in abbreviations and ellipses, as well as
    // closing quotes and punctuation clusters. Never move a line break.
    return value
        .replace(/[ \t]+([,.;:!?])/gu, '$1')
        .replace(/([,;:!?])(?=\p{L})/gu, '$1 ')
        .replace(/\( +/gu, '(')
        .replace(/ +\)/gu, ')')
        .trim()
}

function contextualPattern(key: string): string {
    return [...key.normalize('NFC')]
        .map((character) => {
            if (/\s/u.test(character)) return '\\s+'
            return escapeRegExp(character)
        })
        .join('')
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
        'giu',
    )

    return value.replace(pattern, (...args: unknown[]) => {
        const groups = args.slice(1, entries.length + 1) as Array<string | undefined>
        const index = groups.findIndex(Boolean)
        return index >= 0 ? entries[index].replacement : String(args[0])
    })
}

function commandPrefixes(options: LanguageTextProcessorOptions): string[] {
    if (options.commandPrefix === undefined) return DEFAULT_COMMAND_PREFIXES

    const prefix = options.commandPrefix.trim()
    if (prefix === 'أمر') return ['أمر', 'command']
    return prefix ? [prefix] : ['']
}

function applyCommands(value: string, options: LanguageTextProcessorOptions): string {
    const prefixes = commandPrefixes(options)
    let result = value

    const prefix = prefixes.map((item) => (item ? `${escapeRegExp(item)}\\s+` : '')).join('|')
    const prefixPart = prefix ? `(?:${prefix})` : ''
    for (const [spoken, punctuation] of Object.entries(SPOKEN_PUNCTUATION)) {
        const pattern = new RegExp(
            `(?<!${WORD_CHARACTER})${prefixPart}${escapeRegExp(spoken)}(?!${WORD_CHARACTER})`,
            'giu',
        )
        result = result.replace(pattern, punctuation)
    }

    return result
        .replace(/[ \t]+([,.;:!?])/gu, '$1')
        .replace(/\( +/gu, '(')
        .replace(/ *\n */gu, '\n')
        .trim()
}

function shouldAddTerminalPunctuation(value: string): boolean {
    if (!/\s+\p{L}[\p{L}\p{M}'-]*$/u.test(value)) return false
    if (!/\p{L}$/u.test(value)) return false
    if (/\b(?:mr|mrs|ms|dr|prof|etc|vs|e\.g)$/iu.test(value)) return false
    return true
}

export class EnglishTextProcessor {
    static process(text: string, options: LanguageTextProcessorOptions = {}): string {
        let result = String(text ?? '').normalize('NFC')
        result = normalizeWhitespace(result)

        const protectedText = protectSensitive(result)
        result = protectedText.text

        if (options.dictionary && Object.keys(options.dictionary).length > 0)
            result = applyDictionary(result, options.dictionary)

        const voiceCommands = options.voiceCommands ?? options.commands ?? false
        if (voiceCommands) result = applyCommands(result, options)

        if (options.normalizePunctuation !== false) result = normalizePunctuationSpacing(result)
        result = protectedText.restore(result)

        if (options.autoPunctuation && shouldAddTerminalPunctuation(result)) result += '.'
        return result
    }

    static readonly spokenPunctuation = { ...SPOKEN_PUNCTUATION }
}

export default EnglishTextProcessor
