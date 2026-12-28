#!/usr/bin/env node

/**
 * Run the local TinyASR Arabic benchmark. Audio is synthesized into a temporary
 * directory and removed unless KEEP_SYNTHETIC_AUDIO=1 is set. The benchmark is
 * intentionally local and does not upload audio or transcripts.
 *
 * --gulf uses the Gulf regression fixture and a single ar-Gulf decoder locale.
 * --previous PATH runs the candidate and an extracted previous tree on the
 * exact same PCM in alternating order. The previous tree is read only.
 * --match-locales uses the same decoder tag and each build's own number
 * parser. Omit for historical builds that predate Gulf routing and parsing.
 */

import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawn } from 'node:child_process'
import { gunzipSync } from 'node:zlib'
import { TinyAsrRuntime } from '../resources/js/engines/TinyAsrRuntime.ts'
import { spokenNumbers } from '../resources/js/arabic/SpokenNumbers.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const gulf = process.argv.includes('--gulf')
const paired = process.argv.includes('--paired')
const matched = process.argv.includes('--match-locales')
const previousArg = process.argv.indexOf('--previous')
if (previousArg >= 0 && (!process.argv[previousArg + 1] || process.argv[previousArg + 1].startsWith('--')))
    throw new Error('--previous requires the path to an extracted prior source tree')
const previousRoot = previousArg >= 0 ? resolve(process.argv[previousArg + 1]) : null
if (matched && !previousRoot) throw new Error('--match-locales requires --previous PATH')
const sourceManifest = gulf ? 'tests/Fixtures/gulf-evaluation.json' : 'tests/Fixtures/arabic-benchmark.json'
const source = JSON.parse(await readFile(resolve(root, sourceManifest), 'utf8'))
const sentences = gulf
    ? source.prompts.map((item) => ({
          id: item.id,
          text: item.text,
          locale: 'ar-Gulf',
          group: item.locale,
          numericLabel: item.number,
      }))
    : source.sentences.map((item) => ({
          ...item,
          locale: /^saudi-/u.test(item.id) ? 'ar-Gulf' : 'ar',
          group: item.id.split('-')[0],
          numericLabel: item.id === 'msa-07' ? '12345' : item.id === 'mixed-03' ? '150000' : null,
      }))
if (!sentences.length) throw new Error(`Benchmark fixture ${sourceManifest} contains no prompts`)
const fixtureIds = sentences.map((sentence) => sentence.id)
if (
    new Set(fixtureIds).size !== fixtureIds.length ||
    sentences.some((sentence) => !sentence.id || !sentence.text)
)
    throw new Error(`Benchmark fixture ${sourceManifest} has missing or duplicate prompt IDs`)

const temporary = await mkdtemp(join(tmpdir(), 'filament-voice-synthetic-'))
const synthesizer = process.env.SYNTHESIZER || (process.platform === 'darwin' ? '/usr/bin/say' : 'espeak-ng')
const voice = process.env.SYNTH_VOICE || (process.platform === 'darwin' ? 'Majed' : 'ar')
const ffmpeg = process.env.FFMPEG || 'ffmpeg'
const noiseSnrDb = Number(process.env.NOISE_SNR_DB || 15)
const noiseSeed = Number.parseInt(process.env.NOISE_SEED || '51f15eed', 16) >>> 0
const quietTranscript = gulf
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
])

const run = (command, args) =>
    new Promise((resolvePromise, reject) => {
        const child = spawn(command, args, {
            cwd: root,
            stdio: ['ignore', 'pipe', 'pipe'],
        })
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

function semanticNumbers(value, parse = spokenNumbers) {
    return parse(String(value))
        .map((item) => item.digits)
        .join(' ')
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
        noisy[i] = Math.max(-1, Math.min(1, samples[i] + (random() * 2 - 1) * scale))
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
    if (channels !== 1 || rate !== 16000 || bits !== 16 || dataOffset < 0)
        throw new Error(
            `Expected mono 16 kHz PCM s16le WAV (got ${rate} Hz, ${channels} channel(s), ${bits} bit)`,
        )
    const samples = new Float32Array(Math.floor(dataLength / 2))
    let power = 0
    for (let i = 0; i < samples.length; i++) {
        samples[i] = view.getInt16(dataOffset + i * 2, true) / 32768
        power += samples[i] * samples[i]
    }
    const rms = Math.sqrt(power / Math.max(1, samples.length))
    if (samples.length < 1600 || !Number.isFinite(rms) || rms < 1e-5)
        throw new Error(`Synthesized audio is missing or silent (samples=${samples.length}, rms=${rms})`)
    return { samples, rms }
}

function wordsToText(words, original = false) {
    return words
        .map((word, i) => {
            const item = word
            const text = original && typeof item.originalText === 'string' ? item.originalText : item.text
            return (i && !item.join ? ' ' : '') + text
        })
        .join('')
}

function recognize(runtime, samples, language) {
    const started = performance.now()
    runtime.start(language)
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
            original_transcript: wordsToText(words, true),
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
    const sourcePath = `${stem}.aiff`
    const output = `${stem}.wav`
    const speech = await run(synthesizer, ['-v', voice, '-o', sourcePath, sentence.text])
    if (speech.code !== 0) throw new Error(`speech synthesizer failed: ${speech.stderr.trim()}`)
    const converted = await run(ffmpeg, [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-i',
        sourcePath,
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

async function createRuntime(RuntimeClass, wasmPath, model, vad) {
    return new RuntimeClass(new Uint8Array(await readFile(wasmPath)), model, vad)
}

const assets = process.env.TINYASR_ASSET_DIR
    ? resolve(process.env.TINYASR_ASSET_DIR)
    : resolve(root, '.work/tinyasr-assets')
const rows = []
const runtimes = []
let generationErrors = 0
let initialWasmMemoryBytes = null
let peakWasmMemoryBytes = 0
const candidateWasm =
    previousRoot || paired ? resolve(root, 'dist/tinyasr-relaxed.wasm') : resolve(assets, 'tinyasr.wasm')
const oldWasm = previousRoot ? resolve(previousRoot, 'dist/tinyasr-relaxed.wasm') : null
const oldRuntimeModule = previousRoot
    ? await import(pathToFileURL(resolve(previousRoot, 'resources/js/engines/TinyAsrRuntime.ts')).href)
    : null

const previousNumbers = matched
    ? (await import(pathToFileURL(resolve(previousRoot, 'resources/js/arabic/SpokenNumbers.ts')).href))
          .spokenNumbers
    : spokenNumbers
if (typeof previousNumbers !== 'function') throw new Error('Missing previous number parser')

try {
    const [modelGzip, vadGzip] = await Promise.all([
        readFile(resolve(assets, 'ar.tzf.gz')),
        readFile(resolve(assets, 'silero_vad.onnx.gz')),
    ])
    const model = new Uint8Array(gunzipSync(modelGzip))
    const vad = new Uint8Array(gunzipSync(vadGzip))
    const candidate = await createRuntime(TinyAsrRuntime, candidateWasm, model, vad)
    runtimes.push(candidate)
    const portable = paired
        ? await createRuntime(TinyAsrRuntime, resolve(assets, 'tinyasr.wasm'), model, vad)
        : null
    if (portable) runtimes.push(portable)
    const previous = previousRoot
        ? await createRuntime(oldRuntimeModule.TinyAsrRuntime, oldWasm, model, vad)
        : null
    if (previous) runtimes.push(previous)
    initialWasmMemoryBytes = candidate.memoryBytes
    peakWasmMemoryBytes = initialWasmMemoryBytes

    for (let i = 0; i < sentences.length; i++) {
        const sentence = sentences[i]
        try {
            const wav = await synthesize(sentence, i)
            const audio = pcmFromWav(await readFile(wav))
            const runCase = (scenario, input, seed = null) => {
                const candidateFirst = (i % 2 === 0) === (scenario === 'clean')
                let candidateResult
                let previousResult
                let portableResult
                const runCandidate = () => {
                    candidateResult = recognize(candidate, input, sentence.locale)
                }
                const runPortable = () => {
                    if (portable) portableResult = recognize(portable, input, sentence.locale)
                }
                const runPrevious = () => {
                    if (previous)
                        previousResult = recognize(previous, input, matched ? sentence.locale : 'ar')
                }
                if (candidateFirst) {
                    runCandidate()
                    runPortable()
                    runPrevious()
                } else {
                    runPrevious()
                    runPortable()
                    runCandidate()
                }
                peakWasmMemoryBytes = Math.max(peakWasmMemoryBytes, candidateResult.wasm_memory_bytes)
                const expectedNumeric = numericValue(sentence.text)
                const observedNumeric = numericValue(candidateResult.transcript)
                const expectedSemantic =
                    sentence.numericLabel ??
                    (sentence.id === 'msa-07' ? '12345' : sentence.id === 'mixed-03' ? '150000' : null)
                const observedSemantic = expectedSemantic ? semanticNumbers(candidateResult.transcript) : null
                const expectedProperNouns = properNouns(sentence.text)
                const observedProperNouns = properNouns(candidateResult.transcript)
                const scored = scores(sentence.text, candidateResult.transcript)
                const row = {
                    id: sentence.id,
                    group: sentence.group,
                    locale: sentence.locale,
                    scenario,
                    expected: sentence.text,
                    transcript: candidateResult.transcript,
                    original_transcript: candidateResult.original_transcript,
                    original_differs: candidateResult.original_transcript !== candidateResult.transcript,
                    noise_snr_db: seed === null ? null : noiseSnrDb,
                    noise_seed: seed,
                    audio_samples: input.length,
                    audio_rms: audio.rms,
                    numeric_expected: expectedNumeric || null,
                    numeric_observed: expectedNumeric ? observedNumeric || null : null,
                    numeric_exact: expectedNumeric ? expectedNumeric === observedNumeric : null,
                    numeric_semantic_expected: expectedSemantic,
                    numeric_semantic_observed: expectedSemantic ? observedSemantic || null : null,
                    numeric_semantic_exact: expectedSemantic ? expectedSemantic === observedSemantic : null,
                    proper_noun_expected: expectedProperNouns.length ? expectedProperNouns : null,
                    proper_noun_observed: expectedProperNouns.length ? observedProperNouns : null,
                    proper_noun_exact: expectedProperNouns.length
                        ? expectedProperNouns.every((term) => observedProperNouns.includes(term))
                        : null,
                    ...candidateResult,
                    ...scored,
                }
                if (portableResult) {
                    row.portable_transcript = portableResult.transcript
                    row.portable_latency_ms = portableResult.latency_ms
                    row.identical_transcript = candidateResult.transcript === portableResult.transcript
                }
                if (previousResult) {
                    row.previous_transcript = previousResult.transcript
                    row.previous_original_transcript = previousResult.original_transcript
                    row.previous_latency_ms = previousResult.latency_ms
                    row.previous_duration_seconds = previousResult.duration_seconds
                    row.previous_scores = scores(sentence.text, previousResult.transcript)
                    row.previous_numeric_semantic_observed = expectedSemantic
                        ? semanticNumbers(previousResult.transcript, previousNumbers) || null
                        : null
                    row.previous_numeric_semantic_exact = expectedSemantic
                        ? row.previous_numeric_semantic_observed === expectedSemantic
                        : null
                    row.previous_numeric_observed = expectedNumeric
                        ? numericValue(previousResult.transcript) || null
                        : null
                    row.previous_numeric_exact = expectedNumeric
                        ? row.previous_numeric_observed === expectedNumeric
                        : null
                    const previousProperNouns = properNouns(previousResult.transcript)
                    row.previous_proper_noun_observed = expectedProperNouns.length
                        ? previousProperNouns
                        : null
                    row.previous_proper_noun_exact = expectedProperNouns.length
                        ? expectedProperNouns.every((term) => previousProperNouns.includes(term))
                        : null
                }
                rows.push(row)
                const suffix = quietTranscript ? '' : `\t${candidateResult.transcript}`
                console.log(
                    `${sentence.id}/${scenario}\tWER ${(100 * scored.wer).toFixed(1)}%\tCER ${(100 * scored.cer).toFixed(1)}%\tRTF ${candidateResult.real_time_factor.toFixed(2)}x\t${candidateResult.realtime_speedup.toFixed(2)}x realtime${suffix}`,
                )
            }
            runCase('clean', audio.samples)
            runCase(
                'moderate_noise',
                addModerateNoise(audio.samples, (noiseSeed + i) >>> 0, noiseSnrDb),
                (noiseSeed + i) >>> 0,
            )
        } catch (error) {
            generationErrors++
            rows.push({
                id: sentence.id,
                group: sentence.group,
                locale: sentence.locale,
                scenario: 'generation_or_recognition_error',
                expected: sentence.text,
                error: String(error?.message || error),
            })
            console.error(`${sentence.id}\tERROR\t${String(error?.message || error)}`)
        }
    }
} finally {
    for (const runtime of runtimes) runtime.dispose()
    if (process.env.KEEP_SYNTHETIC_AUDIO !== '1') await rm(temporary, { recursive: true, force: true })
}

const measured = rows.filter((row) => Number.isFinite(row.word_errors))
const summarize = (subset, scoreKey = null) => {
    const totals = subset.reduce(
        (total, row) => {
            const score = scoreKey ? row[scoreKey] : row
            return {
                word_errors: total.word_errors + (score?.word_errors ?? 0),
                word_count: total.word_count + (score?.word_count ?? 0),
                character_errors: total.character_errors + (score?.character_errors ?? 0),
                character_count: total.character_count + (score?.character_count ?? 0),
                latency: total.latency + (scoreKey ? row.previous_latency_ms : row.latency_ms),
                duration: total.duration + (scoreKey ? row.previous_duration_seconds : row.duration_seconds),
                numeric_total:
                    total.numeric_total +
                    ((scoreKey ? row.previous_numeric_semantic_exact : row.numeric_semantic_exact) === null
                        ? 0
                        : 1),
                numeric_matches:
                    total.numeric_matches +
                    (scoreKey
                        ? row.previous_numeric_semantic_exact === true
                            ? 1
                            : 0
                        : row.numeric_semantic_exact === true
                          ? 1
                          : 0),
                lexical_total:
                    total.lexical_total +
                    ((scoreKey ? row.previous_numeric_exact : row.numeric_exact) === null ? 0 : 1),
                lexical_matches:
                    total.lexical_matches +
                    ((scoreKey ? row.previous_numeric_exact : row.numeric_exact) === true ? 1 : 0),
                proper_total:
                    total.proper_total +
                    ((scoreKey ? row.previous_proper_noun_exact : row.proper_noun_exact) === null ? 0 : 1),
                proper_matches:
                    total.proper_matches +
                    ((scoreKey ? row.previous_proper_noun_exact : row.proper_noun_exact) === true ? 1 : 0),
            }
        },
        {
            word_errors: 0,
            word_count: 0,
            character_errors: 0,
            character_count: 0,
            latency: 0,
            duration: 0,
            numeric_total: 0,
            numeric_matches: 0,
            lexical_total: 0,
            lexical_matches: 0,
            proper_total: 0,
            proper_matches: 0,
        },
    )
    return {
        count: subset.length,
        aggregate_wer: totals.word_count ? totals.word_errors / totals.word_count : null,
        aggregate_cer: totals.character_count ? totals.character_errors / totals.character_count : null,
        average_latency_ms: subset.length ? totals.latency / subset.length : null,
        average_duration_seconds: subset.length ? totals.duration / subset.length : null,
        numeric_semantic_exact_matches: totals.numeric_total ? totals.numeric_matches : null,
        numeric_semantic_total: totals.numeric_total || null,
        numeric_exact_matches: totals.lexical_total ? totals.lexical_matches : null,
        numeric_total: totals.lexical_total || null,
        proper_noun_exact_matches: totals.proper_total ? totals.proper_matches : null,
        proper_noun_total: totals.proper_total || null,
    }
}

function groupedSummary(scoreKey = null) {
    const output = {}
    for (const group of new Set(measured.map((row) => row.group))) {
        const groupRows = measured.filter((row) => row.group === group)
        output[group] = {
            clean: summarize(
                groupRows.filter((row) => row.scenario === 'clean'),
                scoreKey,
            ),
            moderate_noise: summarize(
                groupRows.filter((row) => row.scenario === 'moderate_noise'),
                scoreKey,
            ),
            all: summarize(groupRows, scoreKey),
        }
    }
    return output
}

const summaries = {
    clean: summarize(measured.filter((row) => row.scenario === 'clean')),
    moderate_noise: summarize(measured.filter((row) => row.scenario === 'moderate_noise')),
    all: summarize(measured),
}
const report = {
    kind: 'synthetic-local-speech',
    fixture: gulf ? 'gulf-evaluation' : 'arabic-benchmark',
    generated_with: synthesizer,
    voice,
    audio_disposition:
        process.env.KEEP_SYNTHETIC_AUDIO === '1'
            ? 'retained outside repository by caller'
            : 'temporary files removed',
    model_language: 'ar',
    requested_language: gulf ? 'ar-Gulf' : 'ar with Saudi vectors using ar-Gulf',
    measured_count: measured.length,
    recorded_row_count: rows.length,
    requested_count: sentences.length,
    fixture_ids: fixtureIds,
    generation_error_count: generationErrors,
    scenarios: ['clean', 'moderate_noise'],
    noise: {
        type: 'seeded_uniform_white_noise',
        snr_db: noiseSnrDb,
        seed: noiseSeed,
    },
    normalization: 'NFC, remove Unicode punctuation and symbols, collapse whitespace, trim',
    summaries,
    groups: groupedSummary(),
    initial_wasm_memory_bytes: initialWasmMemoryBytes,
    peak_wasm_memory_bytes: peakWasmMemoryBytes,
    rows,
}
if (previousRoot) {
    report.comparison = {
        previous_language: matched ? report.requested_language : 'ar',
        previous_number_parser: matched ? 'previous' : 'candidate',
        previous_source: `extracted tree ${basename(previousRoot)}`,
        candidate: { summaries, groups: groupedSummary() },
        previous: {
            summaries: {
                clean: summarize(
                    measured.filter((row) => row.scenario === 'clean'),
                    'previous_scores',
                ),
                moderate_noise: summarize(
                    measured.filter((row) => row.scenario === 'moderate_noise'),
                    'previous_scores',
                ),
                all: summarize(measured, 'previous_scores'),
            },
            groups: groupedSummary('previous_scores'),
        },
        row_fields: [
            'previous_transcript',
            'previous_original_transcript',
            'previous_latency_ms',
            'previous_duration_seconds',
            'previous_scores',
            'previous_numeric_observed',
            'previous_numeric_exact',
            'previous_numeric_semantic_observed',
            'previous_numeric_semantic_exact',
            'previous_proper_noun_observed',
            'previous_proper_noun_exact',
        ],
    }
}

for (const [name, summary] of Object.entries(report.summaries)) {
    console.log(`Synthetic ${name} WER ${(100 * (summary.aggregate_wer ?? 0)).toFixed(2)}%`)
    console.log(`Synthetic ${name} CER ${(100 * (summary.aggregate_cer ?? 0)).toFixed(2)}%`)
    console.log(`Synthetic ${name} average latency ${summary.average_latency_ms?.toFixed(1)} ms`)
}
console.log(
    `WASM linear memory initial ${report.initial_wasm_memory_bytes} bytes, peak ${report.peak_wasm_memory_bytes} bytes`,
)
if (previousRoot)
    console.log(`Previous-runtime comparison completed against extracted tree ${basename(previousRoot)}`)
if (process.env.SYNTHETIC_REPORT_PATH) {
    const { writeFile } = await import('node:fs/promises')
    await writeFile(resolve(process.env.SYNTHETIC_REPORT_PATH), `${JSON.stringify(report, null, 2)}\n`)
}
if (generationErrors > 0 || rows.length !== sentences.length * 2 || measured.length !== rows.length)
    process.exitCode = 1
if (paired) {
    const pairedRows = measured.filter((row) => row.identical_transcript !== undefined)
    if (pairedRows.length !== measured.length || pairedRows.some((row) => !row.identical_transcript))
        throw new Error('Paired comparison needs identical transcripts for all inputs.')
    console.log('Paired WASM comparison (ms)', {
        portable: pairedRows.reduce((sum, row) => sum + row.portable_latency_ms, 0),
        relaxed: pairedRows.reduce((sum, row) => sum + row.latency_ms, 0),
    })
}
