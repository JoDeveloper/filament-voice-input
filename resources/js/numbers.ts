type NumberKind = 'decimal' | 'integer'

// Maintain decimal strings all the way to the input. Never round a price to a float.
function digits(value: string, kind: NumberKind): string | null {
    const normalized = value
        .replace(/[٠-٩۰-۹]/gu, (digit) => String(digit.charCodeAt(0) & 15))
        .replace(/٫/gu, '.')
        .replace(/[\u00a0\u202f]/gu, ' ')
    const [whole, fraction, extra] = normalized.split('.')
    if (extra !== undefined || (fraction !== undefined && (kind === 'integer' || !/^\d+$/u.test(fraction))))
        return null
    if (!/^(?:\d+|\d{1,3}([,٬' ])\d{3}(?:\1\d{3})*)$/u.test(whole)) return null
    const raw = whole.replace(/\D/gu, '')
    if (raw.length > 15) return null
    return String(Number(raw)) + (fraction === undefined ? '' : '.' + fraction)
}

function arabic(token: string): string {
    return token
        .replace(/[\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/gu, '')
        .replace(/[أإآٱ]/gu, 'ا')
        .replace(/ى/gu, 'ي')
        .replace(/ة/gu, 'ه')
}

function dictionary(groups: Record<number, string>): Map<string, number> {
    const result = new Map<string, number>()
    for (const [value, words] of Object.entries(groups))
        for (const word of words.split(' ')) result.set(arabic(word), Number(value))
    return result
}

const en = dictionary({
    0: 'zero nought',
    1: 'one',
    2: 'two',
    3: 'three',
    4: 'four',
    5: 'five',
    6: 'six',
    7: 'seven',
    8: 'eight',
    9: 'nine',
    10: 'ten',
    11: 'eleven',
    12: 'twelve',
    13: 'thirteen',
    14: 'fourteen',
    15: 'fifteen',
    16: 'sixteen',
    17: 'seventeen',
    18: 'eighteen',
    19: 'nineteen',
    20: 'twenty',
    30: 'thirty',
    40: 'forty',
    50: 'fifty',
    60: 'sixty',
    70: 'seventy',
    80: 'eighty',
    90: 'ninety',
    100: 'hundred',
    1000: 'thousand',
    1e6: 'million',
    1e9: 'billion',
    1e12: 'trillion',
})
const ar = dictionary({
    0: 'صفر',
    1: 'واحد واحدة أحد إحدى',
    2: 'اثنان اثنين اثنا اثني اثنتان اثنتين اثنتا اثنتي اتنين اتنان تنين ثنين',
    3: 'ثلاثة ثلاث تلاتة',
    4: 'أربعة أربع',
    5: 'خمسة خمس',
    6: 'ستة ست',
    7: 'سبعة سبع',
    8: 'ثمانية ثماني ثمان تمانية تماني',
    9: 'تسعة تسع',
    10: 'عشر عشرة',
    20: 'عشرون عشرين',
    30: 'ثلاثون ثلاثين',
    40: 'أربعون أربعين',
    50: 'خمسون خمسين',
    60: 'ستون ستين',
    70: 'سبعون سبعين',
    80: 'ثمانون ثمانين تمانون تمانين',
    90: 'تسعون تسعين',
    100: 'مئة مائة مية',
    200: 'مئتان مائتان مئتين مائتين ميتين',
    300: 'ثلاثمئة ثلاثمائة',
    400: 'أربعمئة أربعمائة',
    500: 'خمسمئة خمسمائة خمسماية',
    600: 'ستمئة ستمائة',
    700: 'سبعمئة سبعمائة',
    800: 'ثمانمئة ثمانمائة تمانمئة تمانمائة',
    900: 'تسعمئة تسعمائة',
    1000: 'ألف آلاف',
    2000: 'ألفين ألفان',
    1e6: 'مليون ملايين',
    2e6: 'مليونين مليونان',
    1e9: 'مليار مليارات',
    2e9: 'مليارين ملياران',
})

const unit = (n: number) => n > 0 && n < 10
const tens = (n: number) => n >= 20 && n < 100
const AND = -1

function group(tokens: number[], isArabic: boolean): number | null {
    // A group has at most one hundred component and one part below 100.
    let hundreds = 0
    if (unit(tokens[0]) && tokens[1] === 100) {
        hundreds = tokens[0] * 100
        tokens = tokens.slice(2)
    } else if (isArabic && tokens[0] >= 100) {
        hundreds = tokens[0]
        tokens = tokens.slice(1)
    }
    if (!tokens.length) return hundreds || null
    if (hundreds && tokens[0] === AND) tokens = tokens.slice(1)
    const [a, b, c] = tokens
    if (tokens.length === 1 && a >= 0 && a < 100 && (!hundreds || a)) return hundreds + a
    if (isArabic) {
        if (tokens.length === 2 && unit(a) && b === 10) return hundreds + a + b
        if (tokens.length === 3 && unit(a) && b === AND && tens(c)) return hundreds + a + c
    } else if (tokens.length === 2 && tens(a) && unit(b)) return hundreds + a + b
    return null
}

function cardinal(words: string[], isArabic: boolean): number | null {
    const lexicon = isArabic ? ar : en
    const values: number[] = []
    for (const word of words) {
        if (word === (isArabic ? 'و' : 'and')) {
            values.push(AND)
            continue
        }
        let value = lexicon.get(word)
        // An attached conjunction is distinct from a word that starts with و, e.g. واحد.
        if (isArabic && value === undefined && word.startsWith('و')) {
            values.push(AND)
            value = ar.get(word.slice(1))
        }
        if (value === undefined) return null
        values.push(value)
    }

    let total = 0
    let previous = Infinity
    let start = 0
    for (let i = 0; i < values.length; i++) {
        if (values[i] < 1000) continue
        const dual = isArabic && [2000, 2e6, 2e9].includes(values[i])
        const scale = dual ? values[i] / 2 : values[i]
        if (scale >= previous || (dual && i !== start)) return null
        const part = isArabic && i === start ? (dual ? 2 : 1) : group(values.slice(start, i), isArabic)
        if (!part) return null
        total += scale * part
        previous = scale
        start = i + 1
        if (values[start] === AND && ++start === values.length) return null
    }
    if (start === values.length) return total || null
    const tail = group(values.slice(start), isArabic)
    return tail === null || (total > 0 && !tail) ? null : total + tail
}

/** Parse an entire non-negative amount, rejecting unknown words or mixed units. */
export function parseNumber(raw: string, kind: NumberKind): string | null {
    const value = raw.trim()
    if (!value || value.length > 256) return null
    if (/\p{N}/u.test(value)) return digits(value, kind)
    const isArabic = /\p{Script=Arabic}/u.test(value)
    const normalized = isArabic
        ? arabic(value)
        : value.toLowerCase().replace(/(?<=[a-z])[-‐‑](?=[a-z])/gu, ' ')
    const words = normalized.split(/\s+/u)
    const marker = words.findIndex((word) =>
        ['point', 'dot', 'decimal', 'فاصله', 'فاصل', 'نقطه'].includes(word),
    )
    const whole = cardinal(marker < 0 ? words : words.slice(0, marker), isArabic)
    if (whole === null) return null
    if (marker < 0) return String(whole)
    if (kind === 'integer' || marker === words.length - 1) return null
    const fraction = words.slice(marker + 1).map((word) => (isArabic ? ar : en).get(word))
    if (fraction.some((n) => n === undefined || n > 9)) return null
    return whole + '.' + fraction.join('')
}
