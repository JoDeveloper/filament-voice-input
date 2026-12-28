#!/usr/bin/env node

/**
 * Compare a fresh local synthetic report with a baseline report. This command
 * reads JSON only. It never synthesizes audio and never calls a network service.
 * With --previous, CURRENT may be a --previous comparison report. The nested
 * candidate and previous summaries are checked directly.
 */

import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function option(name, fallback) {
    const index = process.argv.indexOf(name)
    return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback
}

if (process.argv.includes('--help')) {
    console.log(`Usage: node scripts/check-arabic-benchmark.mjs [options]

Options:
  --baseline PATH   baseline report (default docs/benchmarks.synthetic.json)
  --current PATH    candidate report (default .work/rc3/benchmarks.synthetic.json)
  --previous PATH   compare this report to --current, or use --current.comparison.previous
  --max-wer DELTA   absolute WER regression tolerance (default 0.02)
  --max-cer DELTA   absolute CER regression tolerance (default 0.02)

The checker keeps the legacy lexical number metric and also checks the semantic
number metric when it is present in both reports.`)
    process.exit(0)
}

const baselinePath = resolve(option('--baseline', resolve(root, 'docs/benchmarks.synthetic.json')))
const currentPath = resolve(
    option(
        '--current',
        process.env.ARABIC_BENCHMARK_CURRENT || resolve(root, '.work/rc3/benchmarks.synthetic.json'),
    ),
)
const previousPath = process.argv.includes('--previous') ? resolve(option('--previous', currentPath)) : null
const maxWerDelta = Number(option('--max-wer', process.env.ARABIC_BENCHMARK_MAX_WER_DELTA || 0.02))
const maxCerDelta = Number(option('--max-cer', process.env.ARABIC_BENCHMARK_MAX_CER_DELTA || 0.02))
if (!Number.isFinite(maxWerDelta) || maxWerDelta < 0 || !Number.isFinite(maxCerDelta) || maxCerDelta < 0)
    throw new Error('WER/CER deltas must be finite non-negative numbers')

async function load(path) {
    try {
        return JSON.parse(await readFile(path, 'utf8'))
    } catch (error) {
        throw new Error(`Could not read benchmark report ${path}: ${error.message}`)
    }
}

const currentReport = await load(currentPath)
// Paired reports share one manifest and noise configuration. Their nested
// summaries intentionally omit metadata, so validate the enclosing report.
const nested = !previousPath && !process.argv.includes('--baseline') && currentReport.comparison?.previous
const baseline = nested ? { ...currentReport, ...nested } : await load(previousPath || baselinePath)
const current = currentReport
const checks = []
const failures = []
function check(name, pass, detail) {
    const result = { name, pass, detail }
    checks.push(result)
    if (!pass) failures.push(result)
}
function finite(value, label) {
    if (!Number.isFinite(value)) throw new Error(`${label} is missing or non-numeric`)
    return value
}
function percentage(value) {
    return `${(100 * value).toFixed(2)}%`
}
function scenario(report, name) {
    const value = report?.summaries?.[name]
    if (!value) throw new Error(`Report is missing ${name} summary`)
    return value
}

check(
    'report kind',
    baseline.kind === current.kind && current.kind === 'synthetic-local-speech',
    `${baseline.kind} -> ${current.kind}`,
)
check(
    'model language',
    baseline.model_language === current.model_language && current.model_language === 'ar',
    `${baseline.model_language} -> ${current.model_language}`,
)
check(
    'scenario list',
    JSON.stringify(baseline.scenarios) === JSON.stringify(current.scenarios),
    `${JSON.stringify(baseline.scenarios)} -> ${JSON.stringify(current.scenarios)}`,
)
check(
    'normalization contract',
    baseline.normalization === current.normalization,
    `${baseline.normalization} -> ${current.normalization}`,
)
check(
    'noise configuration',
    JSON.stringify(baseline.noise) === JSON.stringify(current.noise),
    `${JSON.stringify(baseline.noise)} -> ${JSON.stringify(current.noise)}`,
)
check(
    'fixture',
    !baseline.fixture || !current.fixture || baseline.fixture === current.fixture,
    `${baseline.fixture || 'unknown'} -> ${current.fixture || 'unknown'}`,
)
if (currentReport.recorded_row_count != null) {
    check(
        'recorded rows',
        currentReport.recorded_row_count === currentReport.requested_count * currentReport.scenarios.length &&
            currentReport.generation_error_count === 0,
        `${currentReport.recorded_row_count} / ${currentReport.requested_count * currentReport.scenarios.length}, errors ${currentReport.generation_error_count ?? 'unknown'}`,
    )
}
if (Array.isArray(currentReport.fixture_ids) && Array.isArray(currentReport.rows)) {
    const expected = new Set(
        currentReport.fixture_ids.flatMap((id) =>
            currentReport.scenarios.map((scenario) => `${id}/${scenario}`),
        ),
    )
    const actual = currentReport.rows.filter(
        (row) => row.scenario === 'clean' || row.scenario === 'moderate_noise',
    )
    const actualKeys = actual.map((row) => `${row.id}/${row.scenario}`)
    check(
        'fixture row IDs',
        actual.length === expected.size &&
            new Set(actualKeys).size === expected.size &&
            actualKeys.every((key) => expected.has(key)),
        `${actual.length} rows for ${expected.size} expected fixture/scenario pairs`,
    )
}

for (const name of ['clean', 'moderate_noise']) {
    const before = scenario(baseline, name)
    const after = scenario(current, name)
    check(
        `${name} count`,
        before.count === after.count && after.count > 0,
        `${before.count} -> ${after.count}`,
    )
    const beforeWer = finite(before.aggregate_wer, `${name} baseline WER`)
    const afterWer = finite(after.aggregate_wer, `${name} current WER`)
    check(
        `${name} WER`,
        afterWer <= beforeWer + maxWerDelta,
        `${percentage(beforeWer)} -> ${percentage(afterWer)} (allowed +${percentage(maxWerDelta)})`,
    )
    const beforeCer = finite(before.aggregate_cer, `${name} baseline CER`)
    const afterCer = finite(after.aggregate_cer, `${name} current CER`)
    check(
        `${name} CER`,
        afterCer <= beforeCer + maxCerDelta,
        `${percentage(beforeCer)} -> ${percentage(afterCer)} (allowed +${percentage(maxCerDelta)})`,
    )
    check(
        `${name} latency`,
        finite(after.average_latency_ms, `${name} current latency`) > 0,
        `${before.average_latency_ms} -> ${after.average_latency_ms} ms`,
    )
    for (const [label, matchesKey, totalKey] of [
        ['numeric exact match', 'numeric_exact_matches', 'numeric_total'],
        ['numeric semantic match', 'numeric_semantic_exact_matches', 'numeric_semantic_total'],
        ['proper-noun exact match', 'proper_noun_exact_matches', 'proper_noun_total'],
    ]) {
        if (label === 'numeric semantic match' && (before[totalKey] == null || after[totalKey] == null))
            continue
        if (before[totalKey] == null && after[totalKey] == null) continue
        const beforeMatches = before[matchesKey] ?? 0
        const afterMatches = after[matchesKey] ?? 0
        const beforeTotal = before[totalKey] ?? 0
        const afterTotal = after[totalKey] ?? 0
        check(`${name} ${label} denominator`, beforeTotal === afterTotal, `${beforeTotal} -> ${afterTotal}`)
        check(
            `${name} ${label}`,
            afterMatches >= beforeMatches,
            `${beforeMatches}/${beforeTotal} -> ${afterMatches}/${afterTotal}`,
        )
    }
}

const caveats = [
    'The comparison uses temporary local speech synthesis, not consented human recordings.',
    'WER and CER are compared after NFC, punctuation, whitespace, and trim normalization.',
    'Lexical number matching preserves the historical metric. Semantic number matching uses the local bounded spoken-number parser.',
    'The default two-percentage-point WER/CER tolerance is an environment guard, not a quality target.',
    'Latency and memory are reported for review and are not quality gates here.',
]
const result = {
    baseline: nested ? currentReport.comparison.previous_source : previousPath || baselinePath,
    current: currentPath,
    comparison_source: nested ? 'comparison.candidate / comparison.previous' : 'top-level summaries',
    tolerances: { max_wer_delta: maxWerDelta, max_cer_delta: maxCerDelta },
    passed: failures.length === 0,
    checks,
    caveats,
}
console.log(JSON.stringify(result, null, 2))
if (failures.length) process.exitCode = 1
