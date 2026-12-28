import { describe, expect, it } from 'vitest'
import { spokenNumbers } from '../../resources/js/arabic/SpokenNumbers'

describe('spokenNumbers', () => {
    it('reads explicit Arabic cardinal phrases and returns UTF-16 spans', () => {
        expect(spokenNumbers('قيمة العقد مئة وخمسون ألف ريال سعودي')).toEqual([
            {
                start: 11,
                end: 25,
                raw: 'مئة وخمسون ألف',
                digits: '150000',
            },
        ])
    })

    it('supports Gulf forms, attached waw and dual forms', () => {
        expect(spokenNumbers('واثنين وثلاثمية وألفين')).toEqual([
            { start: 0, end: 6, raw: 'واثنين', digits: '2' },
            { start: 7, end: 15, raw: 'وثلاثمية', digits: '300' },
            { start: 16, end: 22, raw: 'وألفين', digits: '2000' },
        ])
    })

    it('supports conservative Sudanese colloquial forms', () => {
        expect(spokenNumbers('السعر تلاتمية وخمسة وعشرين جنيه')).toEqual([
            { start: 6, end: 26, raw: 'تلاتمية وخمسة وعشرين', digits: '325' },
        ])
        expect(spokenNumbers('العدد اتنين وتلتاشر وتمانية')).toEqual([
            { start: 6, end: 11, raw: 'اتنين', digits: '2' },
            { start: 12, end: 19, raw: 'وتلتاشر', digits: '13' },
            { start: 20, end: 27, raw: 'وتمانية', digits: '8' },
        ])
        expect(spokenNumbers('اتناشر ألف، واتنين').map(({ digits }) => digits)).toEqual(['12000', '2'])
        expect(spokenNumbers('تمنمية جنيه')).toEqual([{ start: 0, end: 6, raw: 'تمنمية', digits: '800' }])
    })

    it('recognizes digit runs while preserving leading zeroes', () => {
        expect(spokenNumbers('الرمز ٠٠١٢٣٤ ثم 150 ألف')).toEqual([
            { start: 6, end: 12, raw: '٠٠١٢٣٤', digits: '001234' },
            { start: 16, end: 23, raw: '150 ألف', digits: '150000' },
        ])
    })

    it('rejects dates, decimals, identifiers and unsupported broken phrases', () => {
        expect(spokenNumbers('التاريخ ١٤٤٥/٠١/٠٢، السعر ١٢٫٥، KPI-١٢٣٤، واحد اثنان')).toEqual([
            { start: 42, end: 46, raw: 'واحد', digits: '1' },
            { start: 47, end: 52, raw: 'اثنان', digits: '2' },
        ])
    })

    it('does not treat ordinary words or currency duals as cardinal numbers', () => {
        expect(spokenNumbers('الريال عملة محلية وريالين فقط')).toEqual([])
    })

    it('handles teens, compound hundreds and large Gulf scales', () => {
        expect(spokenNumbers('خمسة عشر')).toEqual([{ start: 0, end: 8, raw: 'خمسة عشر', digits: '15' }])
        expect(spokenNumbers('ثلاث مئة وخمسة وعشرون')).toEqual([
            { start: 0, end: 21, raw: 'ثلاث مئة وخمسة وعشرون', digits: '325' },
        ])
        expect(spokenNumbers('مليونين')).toEqual([{ start: 0, end: 7, raw: 'مليونين', digits: '2000000' }])
    })

    it('supports Persian digits and keeps identifier-like digit fragments out', () => {
        expect(spokenNumbers('القيمة ۱۲۵ ألف، الإصدار v2-3، الوقت 12:30')).toEqual([
            { start: 7, end: 14, raw: '۱۲۵ ألف', digits: '125000' },
        ])
    })

    it('leaves URL path and query numbers opaque', () => {
        expect(spokenNumbers('الرابط https://example.test/a/123?q=456 ثم الرقم 789')).toEqual([
            { start: 49, end: 52, raw: '789', digits: '789' },
        ])
    })
})

it.each([
    ['رقم الطلب صفر صفر خمسة سبعة اثنين', '00572'],
    ['رمز التحقق صفر تسعة واحد ثلاثة', '0913'],
    ['رقم الملف ٠ ٤ ۸ ٧', '0487'],
    ['اثنعش يوم', '12'],
    ['المدة ثمانطعش يوم', '18'],
    ['سبعتعش يوما', '17'],
    ['أحد عشر طلبًا', '11'],
    ['خمسطعش ألف', '15000'],
    ['تسع مئة وأربعة عشر', '914'],
    ['مئتين وثلاثة وعشرين', '223'],
    ['مليون وثلاثمية وخمسين ألف وسبعة', '1350007'],
    ['مليارين وميتين ألف', '2000200000'],
    ['تلاتين جنيه', '30'],
    ['تمانية ألف', '8000'],
    ['اربعتاشر يوم', '14'],
    ['تمنتاشر يوم', '18'],
    ['تسعتاشر يوم', '19'],
    ['مائة و خمسة و عشرون', '125'],
    ['العدد مئة وخمسون ألف ريال', '150000'],
    ['القيمة 150 ألف ريال', '150000'],
])('parses an unambiguous value for %s', (text, digits) => {
    const result = spokenNumbers(text)
    expect(result.map((s) => s.digits)).toEqual([digits])
    expect(text.slice(result[0].start, result[0].end)).toBe(result[0].raw)
})

it.each([
    'صفر ألف',
    '٠ مئة',
    '00004 ألف',
    'https://example.test/عشرون',
    'عشرين@example.com',
    'KPI-١٢',
    '2026 / 12 / 31',
    'سعره 12.75 ألف',
    'صفر مئة',
    'أمر مئة مئة',
    'الرقم 12:15',
    'مليون مليون',
    'الأرقام ۱٫۵ مليون',
    '150 ألف و تم',
])('rejects or bounds malformed values and protected spans in %s', (text) => {
    const values = spokenNumbers(text)
    if (text === '150 ألف و تم') expect(values.map((x) => x.raw)).toEqual(['150 ألف'])
    else expect(values).toEqual([])
})

it.each([
    ['رقم التذكرة هو صفر خمسة واحد ثمانية', '0518'],
    ['رقم المعاملة صفر صفر ثمانية تسعة', '0089'],
    ['أربعة ملايين ومائتي ألف', '4200000'],
    ['مئتي ألف وخمسة وعشرين', '200025'],
])('keeps the full value when a number is in a longer phrase %s', (text, expected) => {
    expect(spokenNumbers(text).map((t) => t.digits)).toEqual([expected])
})

it.each([
    ['اتنين@example.com', []],
    ['KPI-تلاتة', []],
    ['الوقت 12:30 وتمانية', [{ raw: 'وتمانية', digits: '8' }]],
    ['السعر 12.75 ألف وتلاتمية', [{ raw: 'وتلاتمية', digits: '300' }]],
])('keeps Sudanese number-looking fragments protected: %s', (text, expected) => {
    expect(spokenNumbers(text).map(({ raw, digits }) => ({ raw, digits }))).toEqual(expected)
})

it.each([
    ['رقم الموبايل صفر تسعة تلاتة اتنين', '0932'],
    ['رقم الحوالة هو صفر صفر اتنين تمانية', '0028'],
    ['رقم الجوال صفر خمسة ثنتين ثمان', '0528'],
    ['رقم التلفون صفر تمانية ستة سبعة', '0867'],
    ['رقم المعاملة هو صفر سبعه اثنين اثنين', '0722'],
    ['اثنطعش ألف وخمسمية', '12500'],
    ['ثلاثطاش ألف', '13000'],
    ['أربعطاش', '14'],
    ['ستاشر', '16'],
    ['ثمنطعش', '18'],
    ['تسعطاش', '19'],
])('parses the full dialect number in %s', (text, digits) => {
    expect(spokenNumbers(text).map((match) => match.digits)).toEqual([digits])
})

it('never interprets the colloquial fraction two thirds as thirty', () => {
    expect(spokenNumbers('باقي تلتين المبلغ')).toEqual([])
    expect(spokenNumbers('تلتين جنيه')).toEqual([])
})

it.each([
    ['بين 6 و9', ['6', '9']],
    ['المجموع ١٠ و٠٠۷', ['10', '007']],
    ['الأول 4 آلاف و5 آلاف', ['4000', '5000']],
    ['مبلغ و9 آلاف', ['9000']],
    ['موعد 6:45 و9:30', []],
    ['الموعد و27/6', []],
    ['سجل ABCو9 والمرجع ID-و9', []],
    ['اسم و9ABC', []],
    ['رابط https://example.test/و9', []],
] as const)('keeps separate values and protects structured input in %s', (text, digits) => {
    expect(spokenNumbers(text).map((match) => match.digits)).toEqual(digits)
})
