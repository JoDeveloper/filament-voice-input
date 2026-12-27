#!/usr/bin/env node

/**
 * Generate temporary Arabic speech with a local system voice and measure the
 * real TinyASR runtime against the twelve text vectors.
 *
 * This script is an environment benchmark, not a release fixture. The
 * synthesized audio is created under a temporary directory and removed on
 * exit. No voice files are copied into the repository. On macOS the default
 * voice is Majed. Set SYNTH_VOICE to another locally installed Arabic voice,
 * or set SYNTHESIZER to a compatible executable that accepts the same
 * `-v voice -o output text` arguments.
 */

import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { gunzipSync } from 'node:zlib'
import { TinyAsrRuntime } from '../resources/js/engines/TinyAsrRuntime.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(await readFile(resolve(root, 'tests/Fixtures/arabic-benchmark.json'), 'utf8'))
const temporary = await mkdtemp(join(tmpdir(), 'filament-voice-synthetic-'))
const synthesizer = process.env.SYNTHESIZER || (process.platform === 'darwin' ? '/usr/bin/say' : 'espeak-ng')
const voice = process.env.SYNTH_VOICE || (process.platform === 'darwin' ? 'Majed' : 'ar')
const ffmpeg = process.env.FFMPEG || 'ffmpeg'
const noiseSnrDb = Number(process.env.NOISE_SNR_DB || 15)
const noiseSeed = Number.parseInt(process.env.NOISE_SEED || '51f15eed', 16) >>> 0
const properNounTerms = ['المركز الوطني للنخيل والتمور', 'نخلة']
const numberWords = new Set([
    'صفر',
    'واحد',
    'واحدة',
    'اثنان',
    'اثنتان',
    'ثلاثة',
    'ثلاث',
    'أربعة',
    'أربع',
    'خمسة',
    'خمس',
    'ستة',
    'ست',
    'سبعة',
    'سبع',
    'ثمانية',
    'ثمان',
    'تسعة',
    'تسع',
    'عشرة',
    'عشر',
    'مئة',
    'مائة',
    'مئتان',
    'مائتان',
    'ألف',
    'ألفاً',
    'ألفا',
    'مليون',
    'مليار',
    'خمسون',
    'مئة',
    'مائة',
])

const run = (command, args) =>
    new Promise((resolvePromise, reject) => {
        const child = spawn(command, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
        let stdout = ''
        let stderr = ''
        child.stdout.on('data', (chunk) => {
            stdout += chunk
        })
        child.stderr.on('data', (chunk) => {
            stderr += chunk
        })
        child.on('error', reject)
        child.on('close', (code) => resolvePromise({ code, stdout, stderr }))
    })

function metricText(value) {
    return String(value)
        .normalize('NFC')
        .replace(/[\p{P}\p{S}]/gu, ' ')
        .replace(/\s+/gu, ' ')
        .trim()
}

function distance(left, right) {
    const previous = Array.from({ length: right.length + 1 }, (_, i) => i)
    for (let i = 1; i <= left.length; i++) {
        let diagonal = previous[0]
        previous[0] = i
        for (let j = 1; j <= right.length; j++) {
            const above = previous[j]
            previous[j] =
                left[i - 1] === right[j - 1]
                    ? diagonal
                    : Math.min(previous[j] + 1, previous[j - 1] + 1, diagonal + 1)
            diagonal = above
        }
    }
    return previous[right.length]
}

function scores(expected, actual) {
    const cleanExpected = metricText(expected)
    const cleanActual = metricText(actual)
    const expectedWords = cleanExpected ? cleanExpected.split(' ') : []
    const actualWords = cleanActual ? cleanActual.split(' ') : []
    const expectedCharacters = [...cleanExpected.replaceAll(' ', '')]
    const actualCharacters = [...cleanActual.replaceAll(' ', '')]
    return {
        wer: expectedWords.length ? distance(expectedWords, actualWords) / expectedWords.length : null,
        cer: expectedCharacters.length
            ? distance(expectedCharacters, actualCharacters) / expectedCharacters.length
            : null,
        word_errors: distance(expectedWords, actualWords),
        word_count: expectedWords.length,
        character_errors: distance(expectedCharacters, actualCharacters),
        character_count: expectedCharacters.length,
    }
}

function numericValue(value) {
    const clean = metricText(value)
    const digits = [...clean.matchAll(/[0-9٠-٩]+/gu)].map(([match]) =>
        match.replace(/[٠-٩]/gu, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))),
    )
    const words = clean.split(' ').filter((word) => numberWords.has(word))
    return [...digits, ...words].join(' ')
}

function properNouns(value) {
    const clean = metricText(value)
    return properNounTerms.filter((term) => clean.includes(metricText(term)))
}

function addModerateNoise(samples, seed, snrDb) {
    let state = seed >>> 0
    const random = () => {
        state = (state + 0x6d2b79f5) >>> 0
        let value = state
        value = Math.imul(value ^ (value >>> 15), value | 1)
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296
    }
    let power = 0
    for (const sample of samples) power += sample * sample
    const signalRms = Math.sqrt(power / Math.max(1, samples.length))
    const noiseRms = signalRms / Math.pow(10, snrDb / 20)
    const scale = noiseRms / Math.sqrt(1 / 3)
    const noisy = new Float32Array(samples.length)
    for (let i = 0; i < samples.length; i++) {
        const noise = (random() * 2 - 1) * scale
        noisy[i] = Math.max(-1, Math.min(1, samples[i] + noise))
    }
    return noisy
}

function pcmFromWav(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    if (view.getUint32(0, false) !== 0x52494646 || view.getUint32(8, false) !== 0x57415645)
        throw new Error('Expected RIFF/WAVE')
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
            if (view.getUint16(offset, true) !== 1) throw new Error('Only PCM WAV is supported')
            channels = view.getUint16(offset + 2, true)
            rate = view.getUint32(offset + 4, true)
            bits = view.getUint16(offset + 14, true)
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
    const samples = new Float32Array(Math.floor(dataLength / 2))
    for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(dataOffset + i * 2, true) / 32768
    return samples
}

function wordsToText(words) {
    return words.map((word, i) => (i && !word.join ? ' ' : '') + word.text).join('')
}

function recognize(samples) {
    const started = performance.now()
    runtime.start('ar')
    try {
        const events = [...runtime.push(samples), ...runtime.finish()]
        let words = []
        for (const event of events) {
            if (event.type === 'commit') words.push(...event.words)
            else if (event.type === 'replace') words = [...event.words]
        }
        const latency = performance.now() - started
        const duration = samples.length / 16000
        return {
            transcript: wordsToText(words),
            latency_ms: Math.round(latency),
            duration_seconds: Number(duration.toFixed(3)),
            real_time_factor: Number((latency / 1000 / duration).toFixed(3)),
            realtime_speedup: Number((duration / (latency / 1000)).toFixed(3)),
            wasm_memory_bytes: runtime.memoryBytes,
        }
    } catch (error) {
        runtime.cancel()
        throw error
    }
}

async function synthesize(sentence, index) {
    const stem = join(temporary, `${String(index + 1).padStart(2, '0')}-${sentence.id}`)
    const source = `${stem}.aiff`
    const output = `${stem}.wav`
    const speech = await run(synthesizer, ['-v', voice, '-o', source, sentence.text])
    if (speech.code !== 0) throw new Error(`speech synthesizer failed: ${speech.stderr.trim()}`)
    const converted = await run(ffmpeg, [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-i',
        source,
        '-ar',
        '16000',
        '-ac',
        '1',
        '-sample_fmt',
        's16',
        output,
    ])
    if (converted.code !== 0) throw new Error(`ffmpeg failed: ${converted.stderr.trim()}`)
    return output
}

const assets = process.env.TINYASR_ASSET_DIR
    ? resolve(process.env.TINYASR_ASSET_DIR)
    : resolve(root, '.work/tinyasr-assets')
let runtime
const rows = []
let initialWasmMemoryBytes = null
let peakWasmMemoryBytes = 0
try {
    const [wasm, modelGzip, vadGzip] = await Promise.all([
        readFile(resolve(assets, 'tinyasr.wasm')),
        readFile(resolve(assets, 'ar.tzf.gz')),
        readFile(resolve(assets, 'silero_vad.onnx.gz')),
    ])
    runtime = new TinyAsrRuntime(
        new Uint8Array(wasm),
        new Uint8Array(gunzipSync(modelGzip)),
        new Uint8Array(gunzipSync(vadGzip)),
    )
    initialWasmMemoryBytes = runtime.memoryBytes
    peakWasmMemoryBytes = initialWasmMemoryBytes

    for (let i = 0; i < manifest.sentences.length; i++) {
        const sentence = manifest.sentences[i]
        try {
            const wav = await synthesize(sentence, i)
            const samples = pcmFromWav(await readFile(wav))
            const runCase = (scenario, input, seed = null) => {
                const result = recognize(input)
                peakWasmMemoryBytes = Math.max(peakWasmMemoryBytes, result.wasm_memory_bytes)
                const scored = scores(sentence.text, result.transcript)
                const expectedNumeric = numericValue(sentence.text)
                const observedNumeric = numericValue(result.transcript)
                const expectedProperNouns = properNouns(sentence.text)
                const observedProperNouns = properNouns(result.transcript)
                const row = {
                    id: sentence.id,
                    scenario,
                    expected: sentence.text,
                    transcript: result.transcript,
                    noise_snr_db: seed === null ? null : noiseSnrDb,
                    noise_seed: seed,
                    numeric_expected: expectedNumeric || null,
                    numeric_observed: expectedNumeric ? observedNumeric || null : null,
                    numeric_exact: expectedNumeric ? expectedNumeric === observedNumeric : null,
                    proper_noun_expected: expectedProperNouns.length ? expectedProperNouns : null,
                    proper_noun_observed: expectedProperNouns.length ? observedProperNouns : null,
                    proper_noun_exact: expectedProperNouns.length
                        ? expectedProperNouns.every((term) => observedProperNouns.includes(term))
                        : null,
                    ...result,
                    ...scored,
                }
                rows.push(row)
                console.log(
                    `${sentence.id}/${scenario}\tWER ${(100 * scored.wer).toFixed(1)}%\tCER ${(100 * scored.cer).toFixed(1)}%\tRTF ${result.real_time_factor.toFixed(2)}x\t${result.realtime_speedup.toFixed(2)}x realtime\t${result.transcript}`,
                )
            }
            runCase('clean', samples)
            runCase(
                'moderate_noise',
                addModerateNoise(samples, (noiseSeed + i) >>> 0, noiseSnrDb),
                (noiseSeed + i) >>> 0,
            )
        } catch (error) {
            rows.push({
                id: sentence.id,
                scenario: 'generation_or_recognition_error',
                expected: sentence.text,
                error: String(error?.message || error),
            })
            console.error(`${sentence.id}\tERROR\t${String(error?.message || error)}`)
        }
    }
} finally {
    runtime?.dispose()
    if (process.env.KEEP_SYNTHETIC_AUDIO !== '1') await rm(temporary, { recursive: true, force: true })
}

const measured = rows.filter((row) => Number.isFinite(row.word_errors))
const summarize = (subset) => {
    const totals = subset.reduce(
        (total, row) => ({
            word_errors: total.word_errors + row.word_errors,
            word_count: total.word_count + row.word_count,
            character_errors: total.character_errors + row.character_errors,
            character_count: total.character_count + row.character_count,
            latency: total.latency + row.latency_ms,
            rtf: total.rtf + row.real_time_factor,
            speedup: total.speedup + row.realtime_speedup,
            numeric_total: total.numeric_total + (row.numeric_exact === null ? 0 : 1),
            numeric_matches: total.numeric_matches + (row.numeric_exact === true ? 1 : 0),
            proper_total: total.proper_total + (row.proper_noun_exact === null ? 0 : 1),
            proper_matches: total.proper_matches + (row.proper_noun_exact === true ? 1 : 0),
        }),
        {
            word_errors: 0,
            word_count: 0,
            character_errors: 0,
            character_count: 0,
            latency: 0,
            rtf: 0,
            speedup: 0,
            numeric_total: 0,
            numeric_matches: 0,
            proper_total: 0,
            proper_matches: 0,
        },
    )
    return {
        count: subset.length,
        aggregate_wer: totals.word_count ? totals.word_errors / totals.word_count : null,
        aggregate_cer: totals.character_count ? totals.character_errors / totals.character_count : null,
        average_latency_ms: subset.length ? totals.latency / subset.length : null,
        average_real_time_factor: subset.length ? totals.rtf / subset.length : null,
        average_realtime_speedup: subset.length ? totals.speedup / subset.length : null,
        numeric_exact_matches: totals.numeric_total ? totals.numeric_matches : null,
        numeric_total: totals.numeric_total || null,
        proper_noun_exact_matches: totals.proper_total ? totals.proper_matches : null,
        proper_noun_total: totals.proper_total || null,
    }
}
const summaries = {
    clean: summarize(measured.filter((row) => row.scenario === 'clean')),
    moderate_noise: summarize(measured.filter((row) => row.scenario === 'moderate_noise')),
    all: summarize(measured),
}
const report = {
    kind: 'synthetic-local-speech',
    generated_with: synthesizer,
    voice,
    audio_disposition:
        process.env.KEEP_SYNTHETIC_AUDIO === '1'
            ? 'retained outside repository by caller'
            : 'temporary files removed',
    model_language: 'ar',
    measured_count: measured.length,
    requested_count: manifest.sentences.length,
    scenarios: ['clean', 'moderate_noise'],
    noise: { type: 'seeded_uniform_white_noise', snr_db: noiseSnrDb, seed: noiseSeed },
    normalization: 'NFC, remove Unicode punctuation and symbols, collapse whitespace, trim',
    summaries,
    initial_wasm_memory_bytes: initialWasmMemoryBytes,
    peak_wasm_memory_bytes: peakWasmMemoryBytes,
    rows,
}
console.log(`\nSynthetic clean WER ${(100 * report.summaries.clean.aggregate_wer).toFixed(2)}%`)
console.log(`Synthetic clean CER ${(100 * report.summaries.clean.aggregate_cer).toFixed(2)}%`)
console.log(`Synthetic noisy WER ${(100 * report.summaries.moderate_noise.aggregate_wer).toFixed(2)}%`)
console.log(`Synthetic noisy CER ${(100 * report.summaries.moderate_noise.aggregate_cer).toFixed(2)}%`)
console.log(`Synthetic clean average latency ${report.summaries.clean.average_latency_ms?.toFixed(1)} ms`)
console.log(`Synthetic noisy average latency ${report.summaries.moderate_noise.average_latency_ms?.toFixed(1)} ms`)
console.log(
    `Synthetic clean average RTF ${report.summaries.clean.average_real_time_factor?.toFixed(2)}x (${report.summaries.clean.average_realtime_speedup?.toFixed(2)}x realtime)`,
)
console.log(
    `Synthetic noisy average RTF ${report.summaries.moderate_noise.average_real_time_factor?.toFixed(2)}x (${report.summaries.moderate_noise.average_realtime_speedup?.toFixed(2)}x realtime)`,
)
console.log(
    `WASM linear memory initial ${report.initial_wasm_memory_bytes} bytes, peak ${report.peak_wasm_memory_bytes} bytes`,
)
if (process.env.SYNTHETIC_REPORT_PATH) {
    const { writeFile } = await import('node:fs/promises')
    await writeFile(resolve(process.env.SYNTHETIC_REPORT_PATH), `${JSON.stringify(report, null, 2)}\n`)
}
