import { defineConfig } from '@playwright/test'
import baseConfig from './playwright.config'

const parseBoundedInteger = (
    value: string | undefined,
    fallback: number,
    minimum: number,
    maximum: number,
) => {
    const parsed = Number.parseInt(value ?? '', 10)
    return Number.isFinite(parsed) ? Math.min(maximum, Math.max(minimum, parsed)) : fallback
}

const cycles = parseBoundedInteger(process.env.VOICE_STRESS_CYCLES, 100, 1, 500)
const longRun = process.env.VOICE_STRESS_LONG === '1'
const cycleBudgetSeconds = parseBoundedInteger(
    process.env.VOICE_STRESS_MAX_SECONDS,
    Math.min(900, cycles * 5 + 120),
    30,
    1800,
)
const longBudgetSeconds = longRun ? Math.max(240, cycleBudgetSeconds) : 0
const maxSeconds = Math.max(cycleBudgetSeconds, longBudgetSeconds)

export default defineConfig({
    ...baseConfig,
    testDir: 'tests/Stress',
    timeout: Math.min(1_800_000, maxSeconds * 1000 + 30_000),
    workers: 1,
    retries: 0,
    expect: { timeout: 15_000 },
    reporter: 'list',
    use: { ...baseConfig.use },
})
