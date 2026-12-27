#!/usr/bin/env node

/**
 * Print the deterministic Arabic benchmark inventory and optionally run a
 * caller-provided recognizer for each audio fixture.
 *
 * The recognizer command receives the audio path as its final argument and
 * must print JSON with `{ transcript, latency_ms }`. No result is fabricated
 * when a recognizer is absent or fails.
 *
 * Example:
 *   VOICE_INPUT_RECOGNIZER='node scripts/run-tinyasr.mjs' \
 *     node scripts/benchmark-fixtures.mjs
 */

import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { spawn } from 'node:child_process'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const manifestPath = resolve(root, 'tests/Fixtures/arabic-benchmark.json')
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
const normalizeForComparison = (value) =>
    String(value)
        .normalize('NFC')
        .replace(/[.!؟،؛:,]+$/u, '')
        .replace(/\s+/gu, ' ')
        .trim()

console.log(`Arabic benchmark schema ${manifest.schema_version}`)
console.log(`Text vectors: ${manifest.sentences.length}`)
console.log(`Audio fixtures: ${manifest.audio.length}`)
for (const sentence of manifest.sentences) {
    console.log(`${sentence.id}\t${sentence.text}`)
}

const recognizer = process.env.VOICE_INPUT_RECOGNIZER?.trim()
if (!recognizer) {
    console.log('\nNo VOICE_INPUT_RECOGNIZER configured. No recognition result was measured.')
    process.exit(0)
}

const shell = process.platform === 'win32' ? 'cmd.exe' : '/bin/sh'
const shellArgs = process.platform === 'win32' ? ['/d', '/s', '/c'] : ['-c']
const rows = []
for (const fixture of manifest.audio) {
    const started = performance.now()
    const audioPath = resolve(root, fixture.path)
    const command = `${recognizer} ${JSON.stringify(audioPath)}`
    const output = await new Promise((resolvePromise, reject) => {
        const child = spawn(shell, [...shellArgs, command], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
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
    const elapsed = Math.round(performance.now() - started)
    if (output.code !== 0) {
        console.error(`\n${fixture.id}: recognizer exited ${output.code}`)
        if (output.stderr.trim()) console.error(output.stderr.trim())
        process.exitCode = 1
        continue
    }
    let result
    try {
        result = JSON.parse(output.stdout.trim())
    } catch {
        console.error(`\n${fixture.id}: recognizer output was not JSON`)
        process.exitCode = 1
        continue
    }
    const transcript = String(result.transcript ?? '')
    const expected = fixture.transcript
    const exact = transcript === expected
    const normalizedMatch = normalizeForComparison(transcript) === normalizeForComparison(expected)
    rows.push({
        id: fixture.id,
        expected,
        transcript,
        exact,
        normalizedMatch,
        latency_ms: result.latency_ms ?? elapsed,
    })
    console.log(`\n${fixture.id}`)
    console.log(`  expected: ${expected}`)
    console.log(`  actual:   ${transcript}`)
    console.log(`  exact:    ${exact ? 'yes' : 'no'}`)
    console.log(`  normalized:${normalizedMatch ? ' yes' : ' no'}`)
    console.log(`  latency:  ${result.latency_ms ?? elapsed} ms`)
}

if (rows.length) {
    const exact = rows.filter((row) => row.exact).length
    const normalized = rows.filter((row) => row.normalizedMatch).length
    const average = rows.reduce((sum, row) => sum + Number(row.latency_ms), 0) / rows.length
    console.log(`\nMeasured audio fixtures: ${rows.length}`)
    console.log(`Exact transcript matches: ${exact}/${rows.length}`)
    console.log(`Normalized transcript matches: ${normalized}/${rows.length}`)
    console.log(`Average latency: ${average.toFixed(1)} ms`)
}
