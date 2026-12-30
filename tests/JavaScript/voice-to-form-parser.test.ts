import { describe, expect, it } from 'vitest'
import { parseTranscript, type VoiceField } from '../../resources/js/voice-to-form/parser'

function field(
    key: string,
    type: VoiceField['type'],
    aliases: { en?: string[]; ar?: string[] },
    units: string[] = [],
): VoiceField {
    return {
        key,
        label: key,
        type,
        aliases: { en: aliases.en || [], ar: aliases.ar || [] },
        units,
        id: key,
        path: key,
    }
}

const orderFields: VoiceField[] = [
    field('name', 'text', {
        en: ['product name', 'product named', 'name'],
        ar: ['اسم المنتج', 'اسمه'],
    }),
    field('price', 'decimal', { en: ['price'], ar: ['السعر', 'بسعر'] }, ['riyals', 'riyal', 'ريال']),
    field('quantity', 'integer', { en: ['quantity', 'qty'], ar: ['الكمية', 'كمية', 'عدد'] }, [
        'units',
        'unit',
        'وحدة',
        'وحدات',
    ]),
]

const demoFields: VoiceField[] = [
    field('name', 'text', {
        en: ['name', 'product name', 'named', 'called'],
        ar: ['الاسم', 'اسمه', 'اسم المنتج', 'اسم'],
    }),
    field('price', 'decimal', { en: ['price', 'priced at'], ar: ['السعر', 'سعر', 'بسعر'] }, [
        'ريال',
        'ريالات',
        'riyals',
        'riyal',
        'SAR',
    ]),
    field('quantity', 'integer', { en: ['quantity', 'qty'], ar: ['الكمية', 'كمية'] }),
    field('notes', 'text', { en: ['notes'], ar: ['ملاحظات', 'الملاحظات'] }),
]

describe('voice-to-form transcript parser', () => {
    it('extracts English text and numeric values with configured units', () => {
        expect(
            parseTranscript(
                'Add a product named iPhone 15, price 3,500 riyals and quantity twenty',
                orderFields,
            ),
        ).toEqual({
            matches: [
                { key: 'name', value: 'iPhone 15' },
                { key: 'price', value: '3500' },
                { key: 'quantity', value: '20' },
            ],
            issues: [],
        })
    })

    it('extracts Arabic aliases and attached conjunctions', () => {
        expect(parseTranscript('أضف منتج اسمه آيفون بسعر ٣٥٠٠ ريال والكمية ٢٠', orderFields)).toEqual({
            matches: [
                { key: 'name', value: 'آيفون' },
                { key: 'price', value: '3500' },
                { key: 'quantity', value: '20' },
            ],
            issues: [],
        })
    })

    it('uses aliases from both languages in one transcript', () => {
        expect(parseTranscript('product name MacBook price 1,250 riyals الكمية عشرة', orderFields)).toEqual({
            matches: [
                { key: 'name', value: 'MacBook' },
                { key: 'price', value: '1250' },
                { key: 'quantity', value: '10' },
            ],
            issues: [],
        })
    })

    it('reports duplicate fields instead of choosing a value', () => {
        expect(parseTranscript('price 10 riyals and price 20 riyals', orderFields)).toEqual({
            matches: [],
            issues: [{ key: 'price', reason: 'duplicate' }],
        })
    })

    it('reports invalid numeric values and empty values', () => {
        expect(parseTranscript('price many riyals and quantity', orderFields)).toEqual({
            matches: [],
            issues: [
                { key: 'price', reason: 'invalid' },
                { key: 'quantity', reason: 'empty' },
            ],
        })
    })

    it('reports an alias shared by fields as ambiguous', () => {
        const fields = [
            field('customer', 'text', { en: ['name'] }),
            field('product', 'text', { en: ['name'] }),
        ]

        expect(parseTranscript('name Ahmed', fields)).toEqual({
            matches: [],
            issues: [
                { key: 'customer', reason: 'ambiguous' },
                { key: 'product', reason: 'ambiguous' },
            ],
        })
    })

    it('does not match aliases inside longer words', () => {
        expect(parseTranscript('priceless nameplate', orderFields)).toEqual({
            matches: [],
            issues: [],
        })
    })

    it('uses the demo aliases for the English and Arabic commands', () => {
        expect(
            parseTranscript(
                'Add a product named iPhone 15 priced at 3,500 riyals, quantity twenty, notes new phone',
                demoFields,
            ),
        ).toEqual({
            matches: [
                { key: 'name', value: 'iPhone 15' },
                { key: 'price', value: '3500' },
                { key: 'quantity', value: '20' },
                { key: 'notes', value: 'new phone' },
            ],
            issues: [],
        })

        expect(parseTranscript('الاسم قلم السعر خمسة الكمية عشرين', demoFields)).toEqual({
            matches: [
                { key: 'name', value: 'قلم' },
                { key: 'price', value: '5' },
                { key: 'quantity', value: '20' },
            ],
            issues: [],
        })
    })

    it('keeps Arabic price and quantity values separate without a currency', () => {
        const cases = [
            ['السعر عشرون والكمية ثلاثة', [
                { key: 'price', value: '20' },
                { key: 'quantity', value: '3' },
            ]],
            ['السعر ٢٠، والكمية ٣.', [
                { key: 'price', value: '20' },
                { key: 'quantity', value: '3' },
            ]],
            ['الكمية ثلاثة والسعر عشرون', [
                { key: 'quantity', value: '3' },
                { key: 'price', value: '20' },
            ]],
        ] as const

        for (const [transcript, matches] of cases)
            expect(parseTranscript(transcript, demoFields)).toEqual({ matches, issues: [] })

        expect(parseTranscript('السعر 203', demoFields)).toEqual({
            matches: [{ key: 'price', value: '203' }],
            issues: [],
        })
    })

    it('parses English and Arabic labels and number words in one transcript', () => {
        expect(parseTranscript('product name Blue Rose السعر عشرون quantity three', demoFields)).toEqual({
            matches: [
                { key: 'name', value: 'Blue Rose' },
                { key: 'price', value: '20' },
                { key: 'quantity', value: '3' },
            ],
            issues: [],
        })
    })

    it('keeps negative numeric values invalid instead of stripping their sign', () => {
        expect(parseTranscript('price -5', demoFields)).toEqual({
            matches: [],
            issues: [{ key: 'price', reason: 'invalid' }],
        })
        expect(parseTranscript('price - 5', demoFields)).toEqual({
            matches: [],
            issues: [{ key: 'price', reason: 'invalid' }],
        })
    })

    it('accepts sentence punctuation after numbers and configured units', () => {
        expect(parseTranscript('quantity twenty.', demoFields)).toEqual({
            matches: [{ key: 'quantity', value: '20' }],
            issues: [],
        })
        expect(parseTranscript('quantity ٢٠.', demoFields)).toEqual({
            matches: [{ key: 'quantity', value: '20' }],
            issues: [],
        })
        expect(parseTranscript('price ٢٠ ريال.', demoFields)).toEqual({
            matches: [{ key: 'price', value: '20' }],
            issues: [],
        })
    })

    it('keeps offsets correct when an emoji precedes a field alias', () => {
        expect(parseTranscript('✨ name Blue Pen price five quantity twenty', demoFields)).toEqual({
            matches: [
                { key: 'name', value: 'Blue Pen' },
                { key: 'price', value: '5' },
                { key: 'quantity', value: '20' },
            ],
            issues: [],
        })
    })
})

it('keeps product names and punctuation separate from natural connectors', () => {
    expect(
        parseTranscript(
            'The product name is The North Face, the price is 100 riyals, and the quantity is 20.',
            demoFields,
        ).matches,
    ).toEqual([
        { key: 'name', value: 'The North Face' },
        { key: 'price', value: '100' },
        { key: 'quantity', value: '20' },
    ])
    expect(parseTranscript('الاسم هواتف ذكية والسعر مئة ريال والكمية عشرة', demoFields).matches).toEqual([
        { key: 'name', value: 'هواتف ذكية' },
        { key: 'price', value: '100' },
        { key: 'quantity', value: '10' },
    ])
})

describe('products without spoken labels', () => {
    it.each([
        ['Blue Rose, 20, 3.', 'Blue Rose', '20', '3'],
        ['Blue Rose,20,3', 'Blue Rose', '20', '3'],
        ['Coffee. 12. 3.', 'Coffee', '12', '3'],
        ['Rose twelve three', 'Rose', '12', '3'],
        ['Blue Rose, twenty, three', 'Blue Rose', '20', '3'],
        ['Rose twenty and three', 'Rose', '20', '3'],
        ['Rose twelve, twenty three', 'Rose', '12', '23'],
        ['iPhone 15 Pro 3500 1', 'iPhone 15 Pro', '3500', '1'],
        ['iPhone 15, 3,500, 1', 'iPhone 15', '3500', '1'],
        ['ورد عشرين ثلاثة.', 'ورد', '20', '3'],
        ['ورد عشرين وثلاثة', 'ورد', '20', '3'],
        ['ورد، ٢٠ و٣', 'ورد', '20', '3'],
        ['قلم، ٣٥٠٠، ٢', 'قلم', '3500', '2'],
        ['Blue Rose، عشرين، ثلاثة', 'Blue Rose', '20', '3'],
        ['Blue Rose 12.50 3', 'Blue Rose', '12.50', '3'],
        ['Blue Rose, one hundred and twenty five SAR, three', 'Blue Rose', '125', '3'],
    ])('fills all three fields from %s', (text, name, price, quantity) => {
        expect(parseTranscript(text, demoFields)).toEqual({
            matches: [
                { key: 'name', value: name },
                { key: 'price', value: price },
                { key: 'quantity', value: quantity },
            ],
            issues: [],
        })
    })

    it.each([
        'Blue Rose, 20', 'Blue Rose, cheap, 3', 'Rose -20 3', 'Rose - 20 3', 'Rose 20 -3',
        'Rose 20/3', 'Rose 20 30 3', 'Rose twenty 20 3', 'Rose twenty three',
        'Rose one hundred and three', 'Rose twelve point five two', 'ورد ثلاثة وعشرين',
    ])('leaves an incomplete or ambiguous reading alone for %s', text => {
        expect(parseTranscript(text, demoFields).matches).toEqual([])
    })

    it('requires the configured product fields regardless of their order', () => {
        expect(parseTranscript('Rose 20 3', [...demoFields].reverse()).matches).toHaveLength(3)
        expect(parseTranscript('Rose 20 3', demoFields.filter(field => field.key !== 'price')).matches).toEqual([])
        expect(parseTranscript('Rose 20 3', [...demoFields, field('product_name', 'text', {})]).matches).toEqual([])
    })
})
