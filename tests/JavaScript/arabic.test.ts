// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { ArabicTextProcessor } from '../../resources/js/arabic/ArabicTextProcessor'

describe('ArabicTextProcessor', () => {
    it('normalizes whitespace while preserving Arabic diacritics and punctuation', () => {
        expect(ArabicTextProcessor.process('  تم  استلام\n\nالطلب ،  الآن  ')).toBe('تم استلام\n\nالطلب، الآن')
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
        expect(ArabicTextProcessor.process('تم الاستلام فاصلة الآن', { commands: true })).toBe('تم الاستلام، الآن')
        expect(ArabicTextProcessor.process('cmd فاصلة', { commands: true, commandPrefix: 'cmd' })).toBe('،')
    })

    it('normalizes digits according to the selected display style', () => {
        expect(
            ArabicTextProcessor.process('العقد رقم ١٢٣٤٥', { normalizeNumbers: true, numberStyle: 'western' }),
        ).toBe('العقد رقم 12345')
        expect(
            ArabicTextProcessor.process('العقد رقم 12345', { normalizeNumbers: true, numberStyle: 'arabic' }),
        ).toBe('العقد رقم ١٢٣٤٥')
    })

    it('does not rewrite URL and time colons during punctuation cleanup', () => {
        expect(
            ArabicTextProcessor.process('الرابط https://nakhla.test الساعة 12:30', { autoPunctuation: true }),
        ).toBe('الرابط https://nakhla.test الساعة 12:30')
    })

    it('can turn Arabic normalization off without rewriting whitespace', () => {
        expect(ArabicTextProcessor.process('  أ\u0304  ب  ', { normalizeArabic: false })).toBe('  أ\u0304  ب  ')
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
