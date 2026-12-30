import { parseNumber } from './numbers'

export type VoiceField = {
    key: string
    label: string
    type: 'text' | 'decimal' | 'integer'
    aliases: {
        en: string[]
        ar: string[]
    }
    units: string[]
    id: string
    path: string
}

export type ParseIssueReason = 'empty' | 'duplicate' | 'invalid' | 'ambiguous'

export type ParseResult = {
    matches: Array<{ key: string; value: string }>
    issues: Array<{ key: string; reason: ParseIssueReason }>
}

type Normalized = {
    text: string
    starts: number[]
    ends: number[]
}

type Candidate = {
    field: number
    start: number
    end: number
    aliasLength: number
    ambiguousFields?: number[]
}

const ARABIC_MARKS = /[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed]/gu
const PUNCTUATION = /[،؛؟,:!?()[\]{}<>/\\|]+/gu
const WORD = /[\p{L}\p{N}_]/u

function normalizePart(value: string): string {
    return value
        .normalize('NFKC')
        .toLowerCase()
        .replace(ARABIC_MARKS, '')
        .replace(/\u0640/gu, '')
        .replace(/[أإآٱ]/gu, 'ا')
        .replace(/ؤ/gu, 'و')
        .replace(/ئ/gu, 'ي')
        .replace(/ى/gu, 'ي')
        .replace(PUNCTUATION, ' ')
}

/**
 * Build a comparison string while retaining source offsets. A match can then
 * return the user's original text with its casing, digits and punctuation.
 */
function normalizeWithMap(value: string): Normalized {
    const text: string[] = []
    const starts: number[] = []
    const ends: number[] = []

    let source = 0
    while (source < value.length) {
        const start = source
        const codePoint = value.codePointAt(source)
        if (codePoint === undefined) break
        const character = String.fromCodePoint(codePoint)
        source += character.length
        const part = normalizePart(character)

        // Keep one map entry per UTF-16 code unit because indexOf() reports
        // offsets in code units. This also keeps slices correct after emoji
        // or other surrogate-pair characters before a field alias.
        for (let offset = 0; offset < part.length; offset += 1) {
            text.push(part[offset])
            starts.push(start)
            ends.push(source)
        }
    }

    const collapsed: string[] = []
    const collapsedStarts: number[] = []
    const collapsedEnds: number[] = []
    for (let index = 0; index < text.length; index += 1) {
        const character = text[index]
        if (/\s/u.test(character)) {
            if (collapsed.at(-1) === ' ') {
                collapsedEnds[collapsedEnds.length - 1] = ends[index]
            } else {
                collapsed.push(' ')
                collapsedStarts.push(starts[index])
                collapsedEnds.push(ends[index])
            }
            continue
        }
        collapsed.push(character)
        collapsedStarts.push(starts[index])
        collapsedEnds.push(ends[index])
    }

    return {
        text: collapsed.join(''),
        starts: collapsedStarts,
        ends: collapsedEnds,
    }
}

function normalize(value: string): string {
    return normalizeWithMap(value).text.trim()
}

function isWordCharacter(character: string | undefined): boolean {
    return !!character && WORD.test(character)
}

function isAliasStart(text: string, start: number, alias: string): boolean {
    const previous = text[start - 1]
    if (!isWordCharacter(previous)) return true

    // Arabic conjunctions are commonly attached to the next field label.
    if (
        start >= 2 &&
        /^[و]$/u.test(previous) &&
        !isWordCharacter(text[start - 2]) &&
        /^[\u0600-\u06ff]/u.test(alias)
    )
        return true

    return false
}

function isAliasEnd(text: string, end: number): boolean {
    return !isWordCharacter(text[end])
}

function aliasCandidates(fields: VoiceField[]): Array<{ field: number; alias: string }> {
    const candidates: Array<{ field: number; alias: string }> = []
    fields.forEach((field, fieldIndex) => {
        const values = [field.label, ...(field.aliases.en || []), ...(field.aliases.ar || [])]
        const seen = new Set<string>()
        for (const value of values) {
            const alias = normalize(value)
            if (!alias || seen.has(alias)) continue
            seen.add(alias)
            candidates.push({ field: fieldIndex, alias })
        }
    })
    return candidates.sort((left, right) => right.alias.length - left.alias.length)
}

function findCandidates(text: string, fields: VoiceField[]): Candidate[] {
    const found: Array<Candidate> = []
    for (const { field, alias } of aliasCandidates(fields)) {
        let start = text.indexOf(alias)
        while (start >= 0) {
            const end = start + alias.length
            if (isAliasStart(text, start, alias) && isAliasEnd(text, end))
                found.push({ field, start, end, aliasLength: alias.length })
            start = text.indexOf(alias, start + 1)
        }
    }

    // An alias shared by two fields cannot be assigned safely.
    const bySpan = new Map<string, Candidate[]>()
    for (const candidate of found) {
        const key = candidate.start + ':' + candidate.end
        const group = bySpan.get(key) || []
        group.push(candidate)
        bySpan.set(key, group)
    }
    const grouped: Candidate[] = []
    for (const group of bySpan.values()) {
        const fieldsAtSpan = [...new Set(group.map((candidate) => candidate.field))]
        const first = group[0]
        grouped.push({
            field: first.field,
            start: first.start,
            end: first.end,
            aliasLength: Math.max(...group.map((candidate) => candidate.aliasLength)),
            ...(fieldsAtSpan.length > 1 ? { ambiguousFields: fieldsAtSpan } : {}),
        })
    }

    grouped.sort((left, right) => left.start - right.start || right.aliasLength - left.aliasLength)
    const selected: Candidate[] = []
    for (const candidate of grouped) {
        const previous = selected.at(-1)
        if (!previous || candidate.start >= previous.end) selected.push(candidate)
    }
    return selected
}

/** Source offsets of the same labels used by the review parser, including attached Arabic conjunctions. */
export function fieldLabels(text: string, fields: VoiceField[]) {
    if (text.length > 2000) return []
    const normalized = normalizeWithMap(text)
    return findCandidates(normalized.text, fields).map(candidate => ({
        field: candidate.ambiguousFields ? undefined : fields[candidate.field],
        start: normalized.starts[candidate.start],
        end: normalized.ends[candidate.end - 1],
    }))
}

function sourceSlice(original: string, normalized: Normalized, start: number, end: number): string {
    if (start >= end || start >= normalized.starts.length) return ''
    const sourceStart = normalized.starts[start]
    const sourceEnd = normalized.ends[Math.min(end, normalized.ends.length) - 1]
    return original.slice(sourceStart, sourceEnd)
}

function stripLeadingConnectors(value: string): string {
    let current = value.trim()
    let previous = ''
    while (current && current !== previous) {
        previous = current
        current = current
            .replace(/^[\s,:;،؛!?=]+/u, '')
            .replace(/^(?:is|are|equals?|called|named|هو|هي|اسمه|اسمها|باسم|إسمه|إسمها)(?=\s|$)/iu, '')
            .trimStart()
    }
    return current
}

function stripTrailingConnectors(value: string): string {
    let current = value.trim()
    let previous = ''
    while (current && current !== previous) {
        previous = current
        current = current
            .replace(/[\s,:;،؛!?=]+$/u, '')
            .replace(/(?:\s+(?:and|or|then|و|ف|ثم))$/iu, '')
            .trimEnd()
    }
    return current
}

function cleanValue(value: string): string {
    return stripTrailingConnectors(stripLeadingConnectors(value))
        .replace(/^["'“”«»]+/u, '')
        .replace(/["'“”«»]+$/u, '')
        .replace(/[\t\r\n ]+/gu, ' ')
        .trim()
}

function cleanNumericValue(value: string): string {
    return value.replace(/[.。۔]$/u, '').trim()
}

function stripUnit(value: string, units: string[]): string {
    const normalized = normalizeWithMap(value)
    const unitNames = units
        .map((unit) => normalize(unit))
        .filter(Boolean)
        .sort((left, right) => right.length - left.length)

    for (const unit of unitNames) {
        if (!normalized.text.endsWith(unit)) continue
        const start = normalized.text.length - unit.length
        const prefix = normalized.text.slice(0, start)
        const last = prefix.at(-1)
        if (prefix && isWordCharacter(last) && !/\p{N}/u.test(last || '')) continue
        if (start <= 0) return ''
        return value.slice(0, normalized.starts[start]).trim()
    }
    return value
}

function issueFor(
    issues: Array<{ key: string; reason: ParseIssueReason }>,
    key: string,
    reason: ParseIssueReason,
): void {
    if (!issues.some((issue) => issue.key === key)) issues.push({ key, reason })
}

/**
 * Parse a spoken command into configured form fields.
 *
 * This intentionally only understands fields supplied by the host. Unknown
 * words are left in text values and never become fields or actions.
 */
export function parseTranscript(text: string, fields: VoiceField[]): ParseResult {
    const matches: Array<{ key: string; value: string }> = []
    const issues: Array<{ key: string; reason: ParseIssueReason }> = []
    if (text.length > 2000 || !text.trim() || fields.length === 0) return { matches, issues }

    const normalized = normalizeWithMap(text)
    const candidates = findCandidates(normalized.text, fields)
    if (candidates.length === 0) {
        const configured = productFields(fields)
        const product = configured && productValues(text, configured)
        if (product && configured)
            return {
                matches: [
                    { key: configured.name.key, value: product.name },
                    { key: configured.price.key, value: product.price },
                    { key: configured.quantity.key, value: product.quantity },
                ],
                issues,
            }
    }
    const occurrences = new Map<number, Candidate[]>()
    for (const candidate of candidates) {
        const fieldsAtCandidate = candidate.ambiguousFields || [candidate.field]
        for (const field of fieldsAtCandidate) {
            const list = occurrences.get(field) || []
            list.push(candidate)
            occurrences.set(field, list)
            if (candidate.ambiguousFields) issueFor(issues, fields[field].key, 'ambiguous')
        }
    }

    for (const [fieldIndex, fieldOccurrences] of occurrences) {
        const field = fields[fieldIndex]
        if (issues.some((issue) => issue.key === field.key && issue.reason === 'ambiguous')) continue
        if (fieldOccurrences.length > 1) {
            issueFor(issues, field.key, 'duplicate')
            continue
        }

        const occurrence = fieldOccurrences[0]
        const nextStart =
            candidates.find((candidate) => candidate.start > occurrence.start)?.start ??
            normalized.text.length
        const raw = sourceSlice(text, normalized, occurrence.end, nextStart)
        // An English article immediately before another field belongs to that label.
        const value = cleanValue(nextStart === normalized.text.length ? raw : raw.replace(/\s+the\s*$/iu, ''))
        if (!value) {
            issueFor(issues, field.key, 'empty')
            continue
        }

        if (field.type === 'text') {
            matches.push({ key: field.key, value })
            continue
        }

        const withoutUnit = stripUnit(cleanNumericValue(value), field.units)
        const parsed = parseNumber(withoutUnit, field.type)
        if (parsed === null) {
            issueFor(issues, field.key, 'invalid')
            continue
        }
        matches.push({ key: field.key, value: parsed })
    }

    return { matches, issues }
}

/** Match a product name followed by a decimal price and an integer quantity. */
export function productValues(text: string, fields: NonNullable<ReturnType<typeof productFields>>) {
    if (text.length > 2000) return
    const tokens = [...text.matchAll(/[\p{L}\p{M}\p{N}]+(?:(?<=\p{N})(?:[.٫]\p{N}+|[,٬]\p{N}{3}(?!\p{N})))*/gu)]
    if (tokens.length < 3 || tokens.length > 80) return
    const end = (i: number) => tokens[i].index! + tokens[i][0].length
    const gap = (i: number) => text.slice(end(i - 1), tokens[i].index)
    const separator = /^(?:\.\s+|[\s,،;؛:]+)$/u
    const conjunction = /^(?:and|then|و|ثم)$/iu
    const maxWords = 16
    // Scan backwards for the quantity, then take the longest valid price.
    // Keep the original spelling, case and model numbers in the name.
    for (let q = tokens.length - 1; q >= Math.max(2, tokens.length - maxWords); q--) {
        if (!separator.test(gap(q))) continue
        const raw = text.slice(tokens[q].index).trim().replace(/[.!?؟。]+$/u, '').trim()
        const quantityText = stripUnit(raw, fields.quantity.units)
        const quantity = parseNumber(quantityText, 'integer') ??
            (quantityText.startsWith('و') ? parseNumber(quantityText.slice(1), 'integer') : null)
        if (quantity === null) continue
        const until = conjunction.test(tokens[q - 1][0]) ? q - 1 : q
        if (!separator.test(gap(until))) continue

        for (let p = Math.max(1, until - maxWords); p < until; p++) {
            if (!separator.test(gap(p))) continue
            const priceText = text.slice(tokens[p].index, end(until - 1))
            const price = parseNumber(stripUnit(priceText, fields.price.units), 'decimal')
            if (price === null) continue
            // Never split a single number such as “twenty three” or “one
            // hundred and three” unless punctuation makes the boundary clear.
            const between = text.slice(end(until - 1), tokens[q].index)
            if (parseNumber(priceText + between + quantityText, 'decimal') !== null) break
            if (!gap(p).trim() && parseNumber(tokens[p - 1][0], 'decimal') !== null) continue
            const name = text.slice(0, end(p - 1)).trim()
            if (/\p{L}/u.test(name)) return { name, price, quantity }
        }
    }
}

/** Resolve only the conventional product-entry field triplet. */
export function productFields(
    fields: VoiceField[],
): { name: VoiceField; price: VoiceField; quantity: VoiceField } | undefined {
    const one = (keys: string[]) => {
        const found = fields.filter((field) => keys.includes(field.key.toLowerCase()))
        return found.length === 1 ? found[0] : undefined
    }
    const name = one(['name', 'product_name'])
    const price = one(['price'])
    const quantity = one(['quantity'])
    return name?.type === 'text' && price?.type === 'decimal' && quantity?.type === 'integer'
        ? { name, price, quantity }
        : undefined
}
