import type { NumericReviewReason, NumericReviewResult } from '../arabic/NumericReview.js'

const DIGITS = '[0-9٠-٩۰-۹]'
const DIGIT = new RegExp(DIGITS, 'u')
const MONTHS =
    '(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)'
const DATE = new RegExp(
    `(?:${DIGITS}{1,4}\\s*[-/.]\\s*${DIGITS}{1,2}\\s*[-/.]\\s*${DIGITS}{1,4}|${MONTHS}\\s+${DIGITS}{1,2}(?:st|nd|rd|th)?(?:,?\\s+${DIGITS}{2,4})?|${DIGITS}{1,2}(?:st|nd|rd|th)?\\s+${MONTHS}(?:,?\\s+${DIGITS}{2,4})?)`,
    'iu',
)

const NUMBER_WORDS = new Set(
    `zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen
     twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million billion trillion
     first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth
     twentieth thirtieth fortieth fiftieth sixtieth seventieth eightieth ninetieth half halves quarter quarters dozen couple`.split(
        /\s+/u,
    ),
)

function spokenNumber(word: string): boolean {
    return NUMBER_WORDS.has(word.replace(/[’']/gu, '').toLowerCase())
}

const CURRENCY =
    /(?:\b(?:sar|usd|eur|gbp|cad|aud|aed|omr|qar|bhd|kwd|inr)\b|dollars?|euros?|pounds?|riyals?|dirhams?|rupees?|cents?|€|\$|£|¥)/iu
const AMOUNT_CONTEXT =
    /(?:amount|total|price|cost|invoice|balance|payment|fee|salary|rent|budget|tax|discount)/iu
const STRONG_AMOUNT_CONTEXT =
    /(?:amount\s+(?:due|requested|payable|owed|of)|total\s+(?:amount|due|is|was|for)|price\s+(?:of|is|was)|cost\s+(?:of|is|was)|invoice\s+(?:total|amount)|balance\s+(?:due|is|was)|payment\s+(?:amount|due|is|was)|fee\s+(?:amount|due)|how\s+much)/iu

// These cues describe a value the recognizer should have heard. Ordinary
// mentions of "number" or "phone" remain prose and do not trigger review.
const IDENTIFIER_CONTEXT =
    /(?<![\p{L}\p{N}_])(?:\b(?:account|order|reference|ref|invoice|customer|client|case|claim|ticket|tracking|confirmation|booking|reservation|application|employee|membership|policy|passport|license|licence|tax|vat|phone|mobile|telephone|fax|bank|routing|serial|file|contract)\s+(?:id|number|no\.?|code)|\b(?:postal|zip)\s+code|\b(?:verification|security|access|authorization|authorisation|confirmation)\s+(?:code|number|token)|\b(?:id|ssn|pin|otp|iban|vat)\s*(?:number|code)?)(?![\p{L}\p{N}_])/iu

export class EnglishNumericReview {
    static analyze(raw: string, processed = raw): NumericReviewResult {
        const combined = (raw === processed ? raw : `${raw}\n${processed}`)
            .normalize('NFC')
            .replace(/\p{M}/gu, '')
            .toLowerCase()
        const hasDigits = DIGIT.test(combined)
        const hasDate = DATE.test(combined)
        const hasNumberWords = (combined.match(/\p{L}+/gu) ?? []).some(spokenNumber)
        const hasIdentifier = IDENTIFIER_CONTEXT.test(combined)
        const hasAmount =
            (CURRENCY.test(combined) && (hasDigits || hasNumberWords || AMOUNT_CONTEXT.test(combined))) ||
            STRONG_AMOUNT_CONTEXT.test(combined)
        const reasons: NumericReviewReason[] = []

        if (hasDigits) reasons.push('digits')
        if (hasDate) reasons.push('date')
        if (hasAmount) reasons.push('amount')
        if (hasNumberWords) reasons.push('number-word')
        if (hasIdentifier) reasons.push('identifier')

        return {
            requiresReview: reasons.length > 0,
            reasons,
            hasDigits,
            hasDate,
            hasAmount,
            hasNumberWords,
            hasIdentifier,
        }
    }

    static requiresReview(raw: string, processed = raw): boolean {
        return EnglishNumericReview.analyze(raw, processed).requiresReview
    }
}

export default EnglishNumericReview
