import { expect, it, vi } from 'vitest'
import { IdentifierWindow, type Word } from '../../resources/js/engines/TinyAsrRuntime'
import { TranscriptManager } from '../../resources/js/engines/TranscriptManager'

const audio = (seconds: number) => new Float32Array(seconds * 16_000).fill(0.2)
const words = (text = '8071.', prefix = 'رقم'): Word[] => [
    { text: prefix, start: 0.5, end: 1 },
    { text, start: 1.2, end: 4.5 },
]

it('isolates an identifier across chunk boundaries, retaining the original for review and clearing audio', () => {
    const window = new IdentifierWindow()
    const data = audio(6)
    for (let i = 0; i < data.length; i += 640) window.append(data.subarray(i, i + 640))
    const result = words()
    const decoder = vi.fn((samples: Float32Array) => {
        expect(samples[0]).toBe(0)
        expect(samples[4000]).toBeCloseTo(0.2)
        expect(samples.at(-1)).toBe(0)
        return '80971.'
    })
    window.inspect(result, decoder)
    expect(result[1]).toMatchObject({ text: '80971.', originalText: '8071.' })
    expect(decoder.mock.calls[0][0].every((x) => x === 0)).toBe(true)
    expect(data[0]).toBeCloseTo(0.2)
    const transcript = new TranscriptManager()
    transcript.apply({ type: 'commit', words: result })
    expect(transcript.finalText).toBe('رقم 80971.')
    expect(transcript.originalText).toBe('رقم 8071.')
    transcript.reset()
    expect(transcript.originalText).toBeUndefined()
    window.reset()
    window.inspect(words(), decoder)
    expect(decoder).toHaveBeenCalledOnce()
})

it('rejects implausible changes, extra words, leading or trailing digits and substitutions', () => {
    const window = new IdentifierWindow()
    for (const different of [
        '08071',
        '80710',
        '8701',
        '8071',
        '80 971',
        '80971 ريال',
        '٨٠٩٧١',
        '8.0971',
        '809971',
        '80912',
    ]) {
        window.reset()
        window.append(audio(6))
        const result = words()
        window.inspect(result, () => different)
        expect(result).toEqual(words())
    }
})

it('skips amounts, dates, unlabelled digits, ambiguous groups, stale and invalid timestamps', () => {
    const window = new IdentifierWindow()
    window.append(audio(6))
    const decoder = vi.fn(() => '80971')
    for (const result of [
        words('8071.', 'السعر'),
        words('08/07'),
        words('80.71'),
        words('8'),
        words('ABC-8071'),
        [...words('8071'), { text: 'ريال' }],
        [{ text: 'رقم' }, { text: '8071' }],
        [...words().slice(0, 1), { text: '8071', start: 1.2, end: 1.4 }],
    ])
        window.inspect(result, decoder)
    window.append(audio(24))
    window.inspect(words(), decoder)
    expect(decoder).not.toHaveBeenCalled()
})

it('reads a wrapped window by absolute sample time and bounds work on repeated numbers', () => {
    const window = new IdentifierWindow()
    window.append(audio(10))
    window.append(audio(7))
    const decoder = vi.fn(() => '80971')
    for (let i = 0; i < 10; i++) {
        const result = words().map((w) => ({ ...w, start: w.start! + 10, end: w.end! + 10 }))
        window.inspect(result, decoder)
        if (i === 0) expect(result[1].text).toBe('80971.')
    }
    expect(decoder.mock.calls.length).toBeLessThanOrEqual(3)
})

it('accepts isolated serial digits after a labelled noun phrase, leaving the following words outside the window', () => {
    const win = new IdentifierWindow()
    const pcm = audio(8)
    pcm.fill(0.9, 5 * 16000)
    win.append(pcm)
    const result: Word[] = [
        { text: 'رقم', start: 0.1, end: 0.4 },
        { text: 'الطلب', start: 0.7, end: 1 },
        { text: '0531', start: 1.2, end: 4.4 },
        { text: 'في', start: 5, end: 5.2 },
        { text: 'الأرشيف.', start: 5.3, end: 6 },
    ]
    win.inspect(result, (samples) => {
        expect(samples.some((n) => n > 0.3)).toBe(false)
        return '0 0 5 3 1.'
    })
    expect(result[2]).toMatchObject({ text: '00531', originalText: '0531' })
})

it.each([
    ['الحوالة', '٠٧٤٢.', '٠ ٠ ٧ ٤ ٢.', '٠٠٧٤٢.'],
    ['التلفون', '۰۷۴۲', '۰۰۷۴۲', '۰۰۷۴۲'],
    ['الجوال', '0742', '0، 0، 7، 4، 2', '00742'],
    ['الموبايل', '0742', '00742', '00742'],
])(
    'compares a second local reading of رقم %s while preserving its numeral system',
    (noun, first, heard, second) => {
        const win = new IdentifierWindow()
        win.append(audio(6))
        const input = [{ text: 'رقم', end: 0.3 }, ...words(first, noun)]
        win.inspect(input, () => heard)
        expect(input[2]).toMatchObject({ originalText: first, text: second })
    },
)

it.each(['٠0٧٤٢', '۰۰۷۴۲', '٠٠ ٧٤٢', '٠٠٧٤٢ ريال', '٠٧٤٢٣'])(
    'ignores mixed scripts, groups, units and terminal changes in a second reading of ٠٧٤٢: %s',
    (alternative) => {
        const win = new IdentifierWindow()
        win.append(audio(6))
        const input = words('٠٧٤٢')
        win.inspect(input, () => alternative)
        expect(input).toEqual(words('٠٧٤٢'))
    },
)
