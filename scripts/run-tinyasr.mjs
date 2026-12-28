#!/usr/bin/env node

/** Run the checked-in TinyAsrRuntime over one 16 kHz mono WAV. */
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { TinyAsrRuntime } from '../resources/js/engines/TinyAsrRuntime.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const assets = process.env.TINYASR_ASSET_DIR
    ? resolve(process.env.TINYASR_ASSET_DIR)
    : resolve(root, '.work/tinyasr-assets')
const language = process.env.TINYASR_LANGUAGE || 'ar'
const { models } = JSON.parse(await readFile(resolve(root, 'resources/models.json'), 'utf8'))
const bundle = Object.values(models).find(({ languages }) => languages.includes(language))
if (!bundle) throw new Error(`No registered model for ${language}`)
const [wasm, modelGzip, vadGzip] = await Promise.all([
    readFile(resolve(assets, 'tinyasr.wasm')),
    readFile(resolve(assets, bundle.model.file)),
    readFile(resolve(assets, bundle.vad.file)),
])

function pcmFromWav(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    if (view.getUint32(0, false) !== 0x52494646 || view.getUint32(8, false) !== 0x57415645) {
        throw new Error('Expected a RIFF/WAVE file')
    }
    let offset = 12
    let channels = 0
    let rate = 0
    let bits = 0
    let dataOffset = -1
    let dataLength = 0
    while (offset + 8 <= view.byteLength) {
        const kind = view.getUint32(offset, false)
        const size = view.getUint32(offset + 4, true)
        offset += 8
        if (kind === 0x666d7420 && size >= 16) {
            const format = view.getUint16(offset, true)
            channels = view.getUint16(offset + 2, true)
            rate = view.getUint32(offset + 4, true)
            bits = view.getUint16(offset + 14, true)
            if (format !== 1) throw new Error('Only PCM WAV is supported')
        } else if (kind === 0x64617461) {
            dataOffset = offset
            dataLength = size
            break
        }
        offset += size + (size & 1)
    }
    if (channels !== 1 || rate !== 16000 || bits !== 16 || dataOffset < 0) {
        throw new Error(`Expected mono 16 kHz PCM s16le WAV (got ${rate} Hz, ${channels} channel(s), ${bits} bit)`)
    }
    const count = Math.floor(dataLength / 2)
    const samples = new Float32Array(count)
    for (let i = 0; i < count; i++) samples[i] = view.getInt16(dataOffset + i * 2, true) / 32768
    return samples
}

function wordsToText(words) {
    return words.map((word, i) => (i && !word.join ? ' ' : '') + word.text).join('')
}

const input = process.argv.at(-1)
if (!input || input === import.meta.filename) throw new Error('Usage: run-tinyasr.mjs path/to/audio.wav')
const samples = pcmFromWav(await readFile(resolve(input)))
const runtime = new TinyAsrRuntime(
    new Uint8Array(wasm),
    new Uint8Array(gunzipSync(modelGzip)),
    new Uint8Array(gunzipSync(vadGzip)),
)
const started = performance.now()
const all = []
try {
    runtime.start(language)
    // A single push is intentional here. The browser worker may use smaller
    // chunks, but this smoke path measures the exact fixture deterministically.
    all.push(...runtime.push(samples), ...runtime.finish())
} finally {
    runtime.dispose()
}

let words = []
for (const event of all) {
    if (event.type === 'commit') words.push(...event.words)
    else if (event.type === 'replace') words = [...event.words]
    // Partial events are provisional and are intentionally excluded from the
    // final transcript, matching the web demo's commit/replace handling.
}
console.log(
    JSON.stringify({
        transcript: wordsToText(words),
        latency_ms: Math.round(performance.now() - started),
        memory_bytes: runtime.memoryBytes,
    }),
)
