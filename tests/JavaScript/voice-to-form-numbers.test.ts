import { describe, expect, it } from 'vitest'
import { parseNumber } from '../../resources/js/voice-to-form/numbers'

describe('parseNumber', () => {
    it('normalizes numeric scripts and valid grouping', () => {
        expect(parseNumber('1,500', 'integer')).toBe('1500')
        expect(parseNumber('١٬٥٠٠٫٢٥', 'decimal')).toBe('1500.25')
        expect(parseNumber('۱۲ ۳۴۵', 'integer')).toBe('12345')
        expect(parseNumber('1,50', 'integer')).toBeNull()
        expect(parseNumber('1.25', 'integer')).toBeNull()
    })

    it('parses English cardinal numbers', () => {
        expect(parseNumber('three thousand five hundred', 'integer')).toBe('3500')
        expect(parseNumber('one hundred and twenty five', 'integer')).toBe('125')
        expect(parseNumber('twenty-one', 'integer')).toBe('21')
        expect(parseNumber('one million two thousand and six', 'integer')).toBe('1002006')
        expect(parseNumber('three point five zero', 'decimal')).toBe('3.50')
    })

    it('parses Arabic cardinal numbers and forms', () => {
        expect(parseNumber('ثلاثة آلاف وخمسمائة', 'integer')).toBe('3500')
        expect(parseNumber('مئة وخمسة وعشرون', 'integer')).toBe('125')
        expect(parseNumber('عشرين', 'integer')).toBe('20')
        expect(parseNumber('ثلاثة فاصلة خمسة', 'decimal')).toBe('3.5')
        expect(parseNumber('ثلاثة عشر', 'integer')).toBe('13')
    })

    it('rejects signs, malformed grouping, ambiguity and mixed grammar', () => {
        expect(parseNumber('-10', 'integer')).toBeNull()
        expect(parseNumber('negative five', 'integer')).toBeNull()
        expect(parseNumber('one and two', 'integer')).toBeNull()
        expect(parseNumber('one hundred hundred', 'integer')).toBeNull()
        expect(parseNumber('one thousand thousand', 'integer')).toBeNull()
        expect(parseNumber('twenty thirty', 'integer')).toBeNull()
        expect(parseNumber('three point twenty five', 'decimal')).toBeNull()
        expect(parseNumber('ثلاثة واثنان', 'integer')).toBeNull()
        expect(parseNumber('three thousand 500', 'integer')).toBeNull()
    })
})

it.each([
    ['ألف', '1000'],
    ['ألفين وخمسين', '2050'],
    ['ألف ومئة وخمسة', '1105'],
    ['مائة وعشرون', '120'],
    ['خمسمائة وأحد عشر', '511'],
    ['خمس مئة', '500'],
    ['ثلاثمائة', '300'],
    ['مائتين واثنين', '202'],
    ['مليون ومئتان وثلاثة آلاف', '1203000'],
    ['ألفان وأربعمئة', '2400'],
    ['ثلاثة آلاف وخمس مئة', '3500'],
    ['واحد وعشرون', '21'],
    ['إحدى عشرة', '11'],
    ['خمسة وعشرين', '25'],
])('accepts %s', (words, expected) => expect(parseNumber(words, 'integer')).toBe(expected))

it.each([
    'constructor',
    '-five',
    'two and five',
    'ثلاثة أربعة',
    'خمسة وسبعة',
    'ثلاثة مائة سبعة تسع',
    'one hundred zero',
    '٣٫٥٫٧',
    '1 234,567',
])('refuses ambiguous or malformed amount %s', (value) => expect(parseNumber(value, 'decimal')).toBeNull())
