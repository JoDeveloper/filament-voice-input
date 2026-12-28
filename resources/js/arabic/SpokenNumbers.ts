/**
 * Finds explicit Arabic cardinal numbers for review and benchmark reporting.
 *
 * This module deliberately does not rewrite a transcript. It returns source
 * spans and a western-digit value so callers can ask for confirmation before
 * inserting or normalising a value. Ambiguous phrases, machine-readable
 * fragments and malformed number sequences are left out.
 */

export interface SpokenNumberMatch {
    readonly start: number
    readonly end: number
    readonly raw: string
    readonly digits: string
}

type ItemKind =
    'connector' | 'digit' | 'unit' | 'tens' | 'teen' | 'hundred-multiplier' | 'hundred-direct' | 'scale'

interface NumberItem {
    readonly kind: ItemKind
    readonly value: bigint
    /** Large scale represented by this item, for example 1000 for ألف. */
    readonly scale?: bigint
    /** Direct forms such as ألفين and مليونين. */
    readonly direct?: boolean
}

interface Token {
    readonly start: number
    readonly end: number
    readonly raw: string
    readonly item: NumberItem
}

const DIGIT_RUN_RE = /[0-9٠-٩۰-۹]+/u
const TOKEN_RE = /[\p{L}\p{M}]+|[0-9٠-٩۰-۹]+/gu
const MAX_TOKENS = 24

type ItemOptions = { readonly scale?: number | bigint; readonly direct?: boolean }

const item = (kind: ItemKind, value: number, options: ItemOptions = {}): NumberItem => ({
    kind,
    value: BigInt(value),
    ...(options.scale === undefined ? {} : { scale: BigInt(options.scale) }),
    ...(options.direct === undefined ? {} : { direct: options.direct }),
})

/** Normalize orthographic variants without changing the source span. */
function normalizeWord(value: string): string {
    return value
        .normalize('NFC')
        .replace(/[\u064B-\u065F\u0670\u0640]/gu, '')
        .replace(/[أإآٱ]/gu, 'ا')
        .replace(/ى/gu, 'ي')
        .replace(/ة/gu, 'ه')
        .toLowerCase()
}

const WORDS = new Map<string, NumberItem>()

function addWords(kind: ItemKind, value: number, words: readonly string[], options: ItemOptions = {}) {
    const numberItem = item(kind, value, options)
    for (const word of words) WORDS.set(normalizeWord(word), numberItem)
}

addWords('unit', 0, ['صفر'])
addWords('unit', 1, ['واحد', 'واحدة'])
addWords('unit', 2, [
    'اثنان',
    'اثنين',
    'اثنا',
    'اثني',
    'اثنتان',
    'اثنتين',
    'ثنتان',
    'ثنتين',
    // Common Sudanese and Egyptian-style spoken forms.
    'اتنين',
])
addWords('unit', 3, ['ثلاثة', 'ثلاثه', 'ثلاث', 'تلاتة', 'تلاته', 'تلات'])
addWords('unit', 4, ['أربعة', 'اربعة', 'أربعه', 'اربعه', 'أربع', 'اربع'])
addWords('unit', 5, ['خمسة', 'خمسه', 'خمس'])
addWords('unit', 6, ['ستة', 'سته', 'ست'])
addWords('unit', 7, ['سبعة', 'سبعه', 'سبع'])
addWords('unit', 8, ['ثمانية', 'ثمانيه', 'ثمان', 'ثماني', 'تمانية', 'تمانيه', 'تمان'])
addWords('unit', 9, ['تسعة', 'تسعه', 'تسع'])

addWords('teen', 10, ['عشر', 'عشرة', 'عشره'])
addWords('teen', 11, ['حدعش', 'حداشر', 'احدعش', 'احدعشر', 'حدعشر'])
addWords('teen', 12, [
    'اثنعش',
    'اثناعش',
    'اثنعشر',
    'اثناشر',
    'ثنعش',
    'ثنتعش',
    'اثناعشر',
    'اتناشر',
    'اثنطعش',
    'اثنطاش',
])
for (const [i, stem] of ['ثلاث', 'أربع', 'خمس', 'ست', 'سبع', 'ثمان', 'تسع'].entries()) {
    addWords(
        'teen',
        13 + i,
        ['طعش', 'طاش', 'تعش', 'عش', 'تاشر', 'عشر'].map((end) => stem + end),
    )
}
addWords('teen', 13, ['تلتاشر', 'تلاتاشر'])
addWords('teen', 16, ['ستاشر'])
addWords('teen', 18, ['تمنتاشر', 'تمانتاشر', 'ثمنطعش', 'ثمنطاش'])
addWords('tens', 20, ['عشرون', 'عشرين'])
addWords('tens', 30, ['ثلاثون', 'ثلاثين', 'تلاتون', 'تلاتين'])
addWords('tens', 40, ['أربعون', 'اربعون', 'أربعين', 'اربعين'])
addWords('tens', 50, ['خمسون', 'خمسين'])
addWords('tens', 60, ['ستون', 'ستين'])
addWords('tens', 70, ['سبعون', 'سبعين'])
addWords('tens', 80, ['ثمانون', 'ثمانين', 'تمانون', 'تمانين'])
addWords('tens', 90, ['تسعون', 'تسعين'])

addWords('hundred-multiplier', 100, ['مئة', 'مائه', 'مئه', 'مية', 'ميه'])
addWords('hundred-direct', 200, ['مئتان', 'مائتان', 'مئتين', 'مائتين', 'ميتين', 'مئتي', 'مائتي'])
addWords('scale', 1000, ['ألف', 'الف', 'ألفا', 'الفا'], { scale: 1000 })
addWords('scale', 2000, ['ألفان', 'الفان', 'ألفين', 'الفين'], { scale: 1000, direct: true })
addWords('scale', 1000, ['آلاف', 'الاف'], { scale: 1000 })
addWords('scale', 1_000_000, ['مليون'], { scale: 1_000_000 })
addWords('scale', 2_000_000, ['مليونين', 'مليونان'], { scale: 1_000_000, direct: true })
addWords('scale', 1_000_000, ['ملايين'], { scale: 1_000_000 })
addWords('scale', 1_000_000_000, ['مليار'], { scale: 1_000_000_000 })
addWords('scale', 2_000_000_000, ['مليارين', 'ملياران'], { scale: 1_000_000_000, direct: true })
addWords('scale', 1_000_000_000, ['مليارات'], { scale: 1_000_000_000 })

for (const [i, stem] of ['ثلاث', 'أربع', 'خمس', 'ست', 'سبع', 'ثمان', 'تسع'].entries()) {
    addWords(
        'hundred-direct',
        (3 + i) * 100,
        ['مية', 'مئة', 'مائة'].map((end) => stem + end),
    )
}
addWords('hundred-direct', 300, ['تلاتمية', 'تلاتميه', 'تلاتمائة'])
addWords('hundred-direct', 800, ['تمنمية', 'تمنميه', 'تمنمائة'])

const digitValue = (value: string) => value.replace(/[٠-٩۰-۹]/gu, (c) => String(c.charCodeAt(0) & 15))
const connector = item('connector', 0)

function tokenItem(raw: string): NumberItem | undefined {
    if (DIGIT_RUN_RE.test(raw))
        return raw.length <= 32 ? { kind: 'digit', value: BigInt(digitValue(raw)) } : undefined
    const word = normalizeWord(raw)
    if (word === 'و') return connector
    return WORDS.get(word) ?? (word.startsWith('و') ? WORDS.get(word.slice(1)) : undefined)
}

export function isSpokenNumberWord(raw: string): boolean {
    const word = tokenItem(raw)
    return !!word && word.kind !== 'connector' && word.kind !== 'digit'
}

const joined = (token: Token) => token.raw.startsWith('و') && !WORDS.has(normalizeWord(token.raw))
const digit = (token: Token) => token.item.kind === 'digit' || token.item.kind === 'unit'

/** A sub-thousand group has an optional hundreds part and one tail. */
function group(tokens: Token[]): bigint | null {
    let hundreds = 0n
    let i = 0
    const first = tokens[0].item
    if (first.kind === 'digit') {
        if (tokens.length !== 1 || /^0./u.test(digitValue(tokens[0].raw))) return null
        return first.value
    }
    if (first.kind.startsWith('hundred')) {
        hundreds = first.value
        i = 1
    } else if (
        first.kind === 'unit' &&
        first.value >= 3n &&
        tokens[1]?.item.kind === 'hundred-multiplier' &&
        !joined(tokens[1])
    ) {
        hundreds = first.value * 100n
        i = 2
    }
    if (tokens.length === i) return hundreds
    const a = tokens[i].item
    if (a.kind !== 'unit' && a.kind !== 'teen' && a.kind !== 'tens') return null
    if (a.value === 0n) return null
    if (tokens.length === i + 1) return hundreds + a.value
    const b = tokens[i + 1].item
    if (tokens.length !== i + 2 || a.kind !== 'unit') return null
    if (b.kind === 'tens' || (b.kind === 'teen' && b.value === 10n && !joined(tokens[i + 1])))
        return hundreds + a.value + b.value
    return null
}

function cardinal(tokens: Token[]): string | null {
    if (tokens.length === 1 && tokens[0].item.kind === 'digit') return digitValue(tokens[0].raw)
    if (tokens.length === 1 && tokens[0].item.value === 0n) return '0'
    let total = 0n
    let at = 0
    let previousScale: bigint | undefined
    for (const [i, token] of tokens.entries()) {
        const { scale, direct, value } = token.item
        if (!scale) continue
        if (previousScale && scale >= previousScale) return null
        if (at === i) {
            if (['الاف', 'ملايين', 'مليارات'].includes(normalizeWord(token.raw))) return null
            total += value
        } else {
            const n = group(tokens.slice(at, i))
            if (!n || direct || joined(token) || n > 999n) return null
            total += n * scale
        }
        previousScale = scale
        at = i + 1
    }
    if (at !== tokens.length) {
        const n = group(tokens.slice(at))
        if (!n || (previousScale && n >= previousScale)) return null
        total += n
    }
    return String(total)
}

// Decode a sequence as individual digits only with a clear serial-number
// cue. Other adjacent unit words stay separate, e.g. an enumeration.
const SERIAL =
    /(?:^|\s)(?:و?رقم|الرقم|الجوال|الهاتف|رمز|كود)(?:\s+(?:الطلب|المعاملة|التذكرة|البلاغ|التواصل|الملف|الجوال|الهوية|العقد|الهاتف|التحقق|السري|الدخول|الفاتورة|الحساب|المرجع|الشحنة|الحوالة|الموبايل|التلفون|التليفون))?(?:\s+هو)?\s*[:،]?\s*$/u
const PROTECTED =
    /(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"]+|[^\s@]+@[^\s@]+|[0-9٠-٩۰-۹]+(?:[ \t]*[.:/٫٬,،\-–—_][ \t]*[0-9٠-٩۰-۹]+)+(?:[ \t]+(?:آلاف|ألف|الف|مليون|مليار))?/giu

/** UTF-16 offsets are into the original input. Exclusions mask equal lengths. */
export function spokenNumbers(text: string): SpokenNumberMatch[] {
    const visible = text.replace(PROTECTED, (match) => '#'.repeat(match.length))
    const results: SpokenNumberMatch[] = []
    let run: Token[] = []
    const emit = (start: number, end: number, digits: string) =>
        results.push({ start, end, raw: text.slice(start, end), digits })
    const flush = () => {
        const tokens = run
        run = []
        if (!tokens.length || tokens.length > MAX_TOKENS) return
        while (tokens.at(-1)?.item === connector) tokens.pop()
        if (!tokens.length) return
        const start = tokens[0].start
        const end = tokens[tokens.length - 1].end
        if (
            tokens.length >= 2 &&
            tokens.every(
                (t) =>
                    digit(t) &&
                    t.item.value < 10n &&
                    (t.item.kind !== 'digit' || t.raw.length === 1) &&
                    !joined(t),
            ) &&
            SERIAL.test(text.slice(Math.max(0, start - 64), start))
        ) {
            emit(start, end, tokens.map((t) => t.item.value).join(''))
            return
        }
        const parts = tokens.filter((t) => t.item !== connector)
        const value = cardinal(parts)
        if (value !== null) emit(start, end, value)
        else if (parts.every((t) => t.item.kind === 'unit' || (joined(t) && t.item.kind !== 'digit'))) {
            for (const t of parts) {
                const single = cardinal([t])
                if (single !== null) emit(t.start, t.end, single)
            }
        }
    }
    for (const match of visible.matchAll(TOKEN_RE)) {
        const raw = match[0]
        const start = match.index
        const end = start + raw.length
        const previous = run.at(-1)
        if (previous && !/^[ \t]+$/u.test(visible.slice(previous.end, start))) flush()
        // TinyASR often attaches the conjunction to a digit run ("6 و9").
        // Keep the waw outside the span so replacing a value preserves it.
        const afterWaw =
            DIGIT_RUN_RE.test(raw) &&
            visible[start - 1] === 'و' &&
            (start === 1 || /\s/u.test(visible[start - 2]))
        if (afterWaw) flush()
        const before = afterWaw ? '' : (visible[start - 1] ?? '')
        const blocked = /[\p{L}\p{N}_#/@\-–—]/u.test(before + (visible[end] ?? ''))
        let entry = blocked ? undefined : tokenItem(raw)
        if (
            !blocked &&
            /^(?:و?أحد|و?احد|و?إحدى|و?احدى)$/u.test(raw) &&
            /^[ \t]+عشر(?:ة|ه)?(?!\p{L})/u.test(visible.slice(end))
        )
            entry = item('unit', 1)
        if (!entry) flush()
        else if (entry !== connector || run.length) run.push({ start, end, raw, item: entry })
    }
    flush()
    return results
}
