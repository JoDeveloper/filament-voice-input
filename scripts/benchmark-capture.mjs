// Compare built microphone processors in Chromium, excluding audio hardware,
// cross-thread delivery and recognition. Use a trusted local baseline build.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'

const [before, after = 'dist'] = process.argv.slice(2)
assert(before, 'Pass a baseline dist directory and optionally a candidate dist directory')
const builds = await Promise.all(
    [before, after].map((dir) => readFile(join(dir, 'capture-worklet.js'), 'utf8')),
)
const wav = await readFile('tests/Fixtures/audio/arabic_cc0_almais_original.wav')
assert.equal(wav.readUInt32LE(24), 48000)
const start = wav.indexOf('data') + 8
const pcm = Array.from(
    { length: wav.readUInt32LE(start - 4) / 2 },
    (_, i) => wav.readInt16LE(start + i * 2) / 32768,
)
const browser = await chromium.launch()
try {
    const page = await browser.newPage()
    for (const rate of [48000, 44100, 16000]) {
        const result = await page.evaluate(
            ({ builds, pcm, rate }) => {
                // Replay the same PCM at each rate to exercise different filter phases.
                const frames = Array.from({ length: Math.ceil((rate * 10) / 128) }, (_, block) => [
                    [Float32Array.from({ length: 128 }, (_, i) => pcm[(block * 128 + i) % pcm.length])],
                ])
                const processors = builds.map((code) => {
                    let Processor
                    class Worklet {
                        port = {
                            postMessage: ({ samples }) => {
                                if (samples) this.blocks.push(samples)
                            },
                        }
                        blocks = []
                    }
                    new Function('sampleRate', 'AudioWorkletProcessor', 'registerProcessor', code)(
                        rate,
                        Worklet,
                        (_, ctor) => {
                            Processor = ctor
                        },
                    )
                    return Processor
                })
                const times = [[], []]
                let maxError = 0
                for (let round = -2; round < 8; round++) {
                    const output = []
                    for (const i of round % 2 ? [1, 0] : [0, 1]) {
                        const start = performance.now()
                        const worker = new processors[i]()
                        for (const frame of frames) worker.process(frame)
                        worker.port.onmessage({ data: { type: 'stop' } })
                        const elapsed = performance.now() - start
                        if (round >= 0) times[i].push(elapsed)
                        output[i] = worker.blocks
                    }
                    const [a, b] = output
                    if (!a.length || a.length !== b.length) throw new Error('Chunk count differs')
                    for (let i = 0; i < a.length; i++) {
                        if (!a[i].length || a[i].length !== b[i].length) throw new Error('Chunk size differs')
                        for (let j = 0; j < a[i].length; j++)
                            maxError = Math.max(maxError, Math.abs(a[i][j] - b[i][j]))
                    }
                }
                const [beforeMs, afterMs] = times.map((values) => {
                    values.sort((a, b) => a - b)
                    return (values[3] + values[4]) / 2
                })
                return { beforeMs, afterMs, speedup: beforeMs / afterMs, maxError }
            },
            { builds, pcm, rate },
        )
        console.log({ browser: browser.version(), rate, ...result })
        assert(result.maxError <= (rate % 16000 === 0 ? 0 : 1e-7), 'Resampling changed PCM')
    }
} finally {
    await browser.close()
}
