// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { ArabicTextProcessor } from '../../resources/js/arabic/ArabicTextProcessor'

describe('ArabicTextProcessor', () => {
    it('normalizes whitespace while preserving Arabic diacritics and punctuation', () => {
        expect(ArabicTextProcessor.process('  تم  استلام\n\nالطلب ،  الآن  ')).toBe(
            'تم استلام\n\nالطلب، الآن',
        )
        expect(ArabicTextProcessor.process('مُحَمَّد')).toBe('مُحَمَّد')
    })

    it('applies longer dictionary phrases first with Unicode boundaries', () => {
        const result = ArabicTextProcessor.process('نخله في المركز نخله', {
            dictionary: {
                نخله: 'نخلة',
                المركز: 'المركز الوطني للنخيل والتمور',
            },
        })
        expect(result).toBe('نخلة في المركز الوطني للنخيل والتمور نخلة')
        expect(ArabicTextProcessor.process('نخلهن', { dictionary: { نخله: 'نخلة' } })).toBe('نخلهن')
    })

    it('maps explicit local punctuation commands only when enabled', () => {
        expect(ArabicTextProcessor.process('تم الاستلام فاصلة الآن', { commands: false })).toBe(
            'تم الاستلام فاصلة الآن',
        )
        expect(ArabicTextProcessor.process('تم الاستلام فاصلة الآن', { commands: true })).toBe(
            'تم الاستلام، الآن',
        )
        expect(ArabicTextProcessor.process('cmd فاصلة', { commands: true, commandPrefix: 'cmd' })).toBe('،')
    })

    it('normalizes digits according to the selected display style', () => {
        expect(
            ArabicTextProcessor.process('العقد رقم ١٢٣٤٥', {
                normalizeNumbers: true,
                numberStyle: 'western',
            }),
        ).toBe('العقد رقم 12345')
        expect(
            ArabicTextProcessor.process('العقد رقم 12345', { normalizeNumbers: true, numberStyle: 'arabic' }),
        ).toBe('العقد رقم ١٢٣٤٥')
        expect(
            ArabicTextProcessor.process('الرمز 12345', { normalizeNumbers: true, numberStyle: 'persian' }),
        ).toBe('الرمز ۱۲۳۴۵')
        expect(
            ArabicTextProcessor.process('الرمز ۱۲۳۴۵', { normalizeNumbers: true, numberStyle: 'western' }),
        ).toBe('الرمز 12345')
    })

    it('does not rewrite URL and time colons during punctuation cleanup', () => {
        expect(
            ArabicTextProcessor.process('الرابط https://nakhla.test الساعة 12:30', { autoPunctuation: true }),
        ).toBe('الرابط https://nakhla.test الساعة 12:30')
    })

    it('can turn Arabic normalization off without rewriting whitespace', () => {
        expect(ArabicTextProcessor.process('  أ\u0304  ب  ', { normalizeArabic: false })).toBe(
            '  أ\u0304  ب  ',
        )
    })

    it('matches vocalized terminology and keeps the vocalization on the correction', () => {
        expect(ArabicTextProcessor.process('زُرْنَا نَخْلَهُ اليوم', { dictionary: { نخله: 'نخلة' } })).toBe(
            'زُرْنَا نَخْلَةُ اليوم',
        )
    })

    it('keeps URLs, email addresses, identifiers, money, dates and decimals opaque', () => {
        const source =
            'الرابط https://example.test/a١٢٣ البريد name+tag@example.com KPI-١٢٣ المبلغ ١٢٣٫٤٥ ريال التاريخ ١٤٤٥/٠١/٠٢ رقم ١٢٣٤'
        expect(ArabicTextProcessor.process(source, { normalizeNumbers: true, numberStyle: 'western' })).toBe(
            'الرابط https://example.test/a١٢٣ البريد name+tag@example.com KPI-١٢٣ المبلغ ١٢٣٫٤٥ ريال التاريخ ١٤٤٥/٠١/٠٢ رقم 1234',
        )
    })

    it('normalizes Arabic punctuation without adding trailing spaces', () => {
        expect(ArabicTextProcessor.process('مرحباً ،   كيف : حال ؟')).toBe('مرحباً، كيف: حال؟')
    })
})

it('adds conservative terminal punctuation only on request, and keeps dates and amounts intact', () => {
    const p = ArabicTextProcessor.process
    expect(p('تم استلام الطلب', { autoPunctuation: true })).toBe('تم استلام الطلب.')
    expect(p('تم استلام الطلب')).toBe('تم استلام الطلب')
    expect(p('المبلغ ١٢:٣٠', { autoPunctuation: true })).toBe('المبلغ ١٢:٣٠')
    expect(p('الطلب ١٢٣٤', { dictionary: { '١٢٣٤': '٤٣٢١' } })).toBe('الطلب ١٢٣٤')
    expect(p('نخله', { dictionary: { نخله: 'نخلة', نخلة: 'شجرة' } })).toBe('نخلة')
    expect(p('الجملة أمر نقطة', { commands: true, commandPrefix: 'أمر' })).toBe('الجملة.')
})

it('preserves private-use characters and long lists of machine-readable numbers', () => {
    const example = '\uE000\uE100\uE001 ' + '١٢٫٥ '.repeat(6200).trim()
    expect(ArabicTextProcessor.process(example, { normalizeNumbers: true }) === example).toBe(true)
})

it('leaves prefixed currencies and Arabic identifiers intact during display conversion', () => {
    const example = 'المبلغ SAR ١٢٣ وطلب رقم-١٢٣٤'
    expect(ArabicTextProcessor.process(example, { normalizeNumbers: true })).toBe(example)
})
