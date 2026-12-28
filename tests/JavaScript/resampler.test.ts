import { describe, expect, it } from 'vitest'
import { AudioResampler } from '../../resources/js/audio/AudioResampler'

// Direct, unoptimized windowed sinc. Keep the original center convention,
// clipping and edge padding independent of the worklet's phase tables.
function reference(input: Float32Array, rate: number, outputRate: number) {
    const cutoff = 0.46 * Math.min(1, outputRate / rate)
    const samples = input.map((x) => (Number.isFinite(x) ? Math.max(-1, Math.min(1, x)) : 0))
    const output: number[] = []
    for (let position = 0; position < samples.length; position += rate / outputRate) {
        let weighted = 0
        let sum = 0
        const center = Math.floor(position)
        for (let i = -15; i <= 16; i++) {
            const distance = i - (position - center)
            if (Math.abs(distance) >= 16) continue
            const sinc =
                Math.abs(distance) < 1e-8
                    ? 1
                    : Math.sin(2 * Math.PI * cutoff * distance) / (Math.PI * distance)
            const weight = sinc * (0.5 + 0.5 * Math.cos((Math.PI * distance) / 16))
            weighted += samples[Math.max(0, Math.min(samples.length - 1, center + i))] * weight
            sum += weight
        }
        output.push(Math.max(-1, Math.min(1, weighted / sum)))
    }
    return Float32Array.from(output)
}

describe('streaming microphone filter', () => {
    it.each([
        [16_000, 16_000],
        [32_000, 16_000],
        [48_000, 16_000],
        [96_000, 16_000],
        [44_100, 16_000],
        [8_000, 16_000],
        [48_000, 22_050],
    ])('matches the direct filter from %i Hz to %i Hz across chunk boundaries', (rate, outputRate) => {
        const input = Float32Array.from(
            { length: rate + 3 },
            (_, i) => 1.1 * Math.cos(i * 0.113) - 0.2 * Math.sin(i),
        )
        input.set([NaN, Infinity, -Infinity, -1.5, 1.5], 126)
        const expected = reference(input, rate, outputRate)
        const resampler = new AudioResampler({
            inputSampleRate: rate,
            outputSampleRate: outputRate,
            chunkSize: 97,
        })
        for (const size of [1, 128, 317, input.length]) {
            const blocks = []
            for (let i = 0; i < input.length; i += size)
                blocks.push(...resampler.push(input.subarray(i, i + size)))
            expect(blocks.every((block) => block.length === 97)).toBe(true)
            blocks.push(...resampler.flush())
            let offset = 0
            let error = 0
            for (const block of blocks)
                for (const sample of block) error = Math.max(error, Math.abs(sample - expected[offset++]))
            expect(offset).toBe(expected.length)
            expect(error).toBeLessThanOrEqual(rate % outputRate === 0 ? 0 : 1e-7)
        }
    })

    it('preserves tiny tails and never reuses a returned block after reset', () => {
        const filter = new AudioResampler({ inputSampleRate: 16_000, chunkSize: 8 })
        expect(filter.flush()).toEqual([])
        filter.push(Float32Array.of(0.25))
        const tail = filter.flush()
        filter.push(new Float32Array(17).fill(1))
        filter.reset()
        const blocks = filter.push(new Float32Array(25).fill(-0.5))
        filter.flush()
        filter.push(new Float32Array(40))
        expect(tail).toEqual([Float32Array.of(0.25)])
        expect(blocks).toEqual([new Float32Array(8).fill(-0.5)])
    })
})
