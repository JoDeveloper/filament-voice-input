import { describe, expect, it } from 'vitest'
import { EnglishNumericReview } from '../../resources/js/english/EnglishNumericReview'
import { EnglishTextProcessor } from '../../resources/js/english/EnglishTextProcessor'
import {
    isArabicLanguage,
    isEnglishLanguage,
    normalizeLanguage,
    processTranscript,
    requiresNumericReview,
} from '../../resources/js/languages/TextProcessor'

describe('EnglishTextProcessor', () => {
    it('normalizes English locale tags without changing the language family', () => {
        expect(normalizeLanguage('en-US')).toBe('en-us')
        expect(normalizeLanguage('en_GB')).toBe('en-gb')
        expect(normalizeLanguage('  EN  ')).toBe('en')
        expect(isArabicLanguage('ar-Gulf')).toBe(true)
        expect(isArabicLanguage('ar_Gulf')).toBe(true)
        expect(isArabicLanguage('arc')).toBe(false)
        expect(isArabicLanguage('arn')).toBe(false)
        expect(isEnglishLanguage('en')).toBe(true)
        expect(isEnglishLanguage('en-GB')).toBe(true)
        expect(isEnglishLanguage('eng')).toBe(false)
        expect(isArabicLanguage('en-US')).toBe(false)
    })

    it('applies the English route for regional English and leaves Arabic on its existing route', () => {
        expect(
            processTranscript('  Please  review  this  ', {
                language: 'en-US',
            }),
        ).toBe('Please review this')
        expect(processTranscript('تم  استلام  الطلب', { language: 'ar-Gulf' })).toBe('تم استلام الطلب')
    })

    it('does not apply Arabic digit conversion or spoken-number rewriting to English', () => {
        const source = 'The code is ١٢٣٤ and the identifier is ABC-123.'

        expect(
            EnglishTextProcessor.process(source, {
                normalizeNumbers: true,
                numberStyle: 'western',
                dictionary: { one: 'won' },
            }),
        ).toBe(source)
    })

    it('uses the dictionary for prose while preserving URLs, emails and identifiers', () => {
        const source =
            'Please use colour in New York. Visit https://example.test/a,b, email me at name+tag@example.com, and keep KPI-123 unchanged.'

        expect(
            EnglishTextProcessor.process(source, {
                dictionary: { colour: 'color', 'New York': 'NYC', KPI: 'metric' },
            }),
        ).toBe(
            'Please use color in NYC. Visit https://example.test/a,b, email me at name+tag@example.com, and keep KPI-123 unchanged.',
        )
    })

    it('keeps decoder punctuation, quoted text and currency codes intact', () => {
        const text = 'The U.S. office said "Water is wet..." and paid USD 1,230.45.'
        expect(EnglishTextProcessor.process(text, { dictionary: { USD: 'dollars' } })).toBe(text)
        expect(EnglishTextProcessor.process('Wait... Really?!')).toBe('Wait... Really?!')
    })

    it('requires an explicit command prefix by default and supports a custom prefix', () => {
        expect(EnglishTextProcessor.process('Please comma review', { commands: true })).toBe(
            'Please comma review',
        )
        expect(
            EnglishTextProcessor.process('Please command comma review command period', { commands: true }),
        ).toBe('Please, review.')
        expect(EnglishTextProcessor.process('Please أمر comma review', { commands: true })).toBe(
            'Please, review',
        )
        expect(
            EnglishTextProcessor.process('Please voice question mark', {
                commands: true,
                commandPrefix: 'voice',
            }),
        ).toBe('Please?')
        expect(
            EnglishTextProcessor.process('أمر comma', {
                commands: true,
                commandPrefix: 'أمر',
            }),
        ).toBe(',')
        expect(
            EnglishTextProcessor.process('command comma', {
                commands: true,
                commandPrefix: 'أمر',
            }),
        ).toBe(',')
    })

    it('adds terminal punctuation only when requested and never after a numeric value', () => {
        expect(EnglishTextProcessor.process('Please review this')).toBe('Please review this')
        expect(EnglishTextProcessor.process('Please review this', { autoPunctuation: true })).toBe(
            'Please review this.',
        )
        expect(EnglishTextProcessor.process('The time is 12:30', { autoPunctuation: true })).toBe(
            'The time is 12:30',
        )
    })

    it('keeps unsupported language tags on a neutral path', () => {
        expect(
            processTranscript('  Bonjour  ,  monde  ', {
                language: 'fr-CA',
                commands: true,
                autoPunctuation: true,
                dictionary: { Bonjour: 'Salut' },
            }),
        ).toBe('Salut , monde')
        expect(processTranscript('Bonjour command comma monde', { language: 'fr' })).toBe(
            'Bonjour command comma monde',
        )
    })
})

describe('EnglishNumericReview', () => {
    it('detects digits, dates, currencies and English number words without rewriting them', () => {
        const amount = EnglishNumericReview.analyze('The invoice total is $125.50')
        expect(amount.requiresReview).toBe(true)
        expect(amount.hasDigits).toBe(true)
        expect(amount.hasAmount).toBe(true)

        const date = EnglishNumericReview.analyze('The meeting is on December 27, 2026')
        expect(date.hasDate).toBe(true)

        const spoken = EnglishNumericReview.analyze('Please send twenty five dollars')
        expect(spoken.hasNumberWords).toBe(true)
        expect(spoken.hasAmount).toBe(true)
    })

    it('detects identifier context even when the value was lost', () => {
        const result = EnglishNumericReview.analyze('Please enter your account number')

        expect(result.requiresReview).toBe(true)
        expect(result.hasIdentifier).toBe(true)
    })

    it('does not infer a numeric value from ordinary prose', () => {
        expect(EnglishNumericReview.analyze('The number theory course is interesting').requiresReview).toBe(
            false,
        )
        expect(EnglishNumericReview.analyze('Dollars are used in many countries').requiresReview).toBe(false)
        expect(EnglishNumericReview.analyze('Someone reviewed the file').requiresReview).toBe(false)
    })

    it('checks raw and processed text so post-processing cannot hide numbers', () => {
        const result = EnglishNumericReview.analyze('The order number is 12345', 'The order number is')

        expect(result.requiresReview).toBe(true)
        expect(result.hasDigits).toBe(true)
    })
})

describe('language text processor boundary', () => {
    it('keeps Arabic numeric review behavior and adds English review behavior', () => {
        expect(requiresNumericReview('العقد رقم ١٢٣٤', 'العقد رقم 1234', 'ar')).toBe(true)
        expect(requiresNumericReview('Please enter your account number', undefined, 'en-GB')).toBe(true)
        expect(requiresNumericReview('Please review the file', undefined, 'en')).toBe(false)
    })
})
