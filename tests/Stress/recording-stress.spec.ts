import { expect, test, type Page, type Locator, type CDPSession } from '@playwright/test'
import { inlineSurface, setReviewMode } from '../Browser/inline'

const cycles = boundedInteger(process.env.VOICE_STRESS_CYCLES, 100, 1, 500)
const sampleEvery = boundedInteger(process.env.VOICE_STRESS_SAMPLE_EVERY, 10, 1, 100)
const recordMilliseconds = boundedInteger(process.env.VOICE_STRESS_RECORD_MS, 1850, 300, 10_000)
const longRun = process.env.VOICE_STRESS_LONG === '1'
const cycleBudgetSeconds = boundedInteger(
    process.env.VOICE_STRESS_MAX_SECONDS,
    Math.min(900, cycles * 5 + 120),
    30,
    1800,
)
const maxSeconds = longRun ? Math.max(240, cycleBudgetSeconds) : cycleBudgetSeconds

function boundedInteger(
    value: string | undefined,
    fallback: number,
    minimum: number,
    maximum: number,
): number {
    const parsed = Number.parseInt(value ?? '', 10)
    return Number.isFinite(parsed) ? Math.min(maximum, Math.max(minimum, parsed)) : fallback
}

const action = (page: Page, id: string) => page.locator(`[data-voice-action="${id}"]`)
const input = (page: Page, name: string) => page.locator(`[id="form.${name}"]`).first()
const trigger = (field: Locator) =>
    field.locator('xpath=ancestor::*[@data-voice-input][1]').locator('[data-voice-trigger]')
const review = (page: Page) => page.locator('.fvi-inline .fvi-transcript')

type PerformanceSample = {
    cycle: number
    wall_ms: number
    heap_used_bytes: number
    heap_total_bytes: number
    task_duration_ms: number | null
    cpu_percent: number | null
}

async function load(page: Page) {
    const response = await page.goto('/voice-input')
    expect(response?.status()).toBe(200)
    await expect(trigger(input(page, 'title'))).toBeVisible()
}

async function installTrackObserver(page: Page) {
    await page.addInitScript(() => {
        const tracks: MediaStreamTrack[] = []
        const devices = navigator.mediaDevices
        const original = devices.getUserMedia.bind(devices)
        devices.getUserMedia = async (constraints) => {
            const stream = await original(constraints)
            tracks.push(...stream.getTracks())
            return stream
        }
        Object.assign(window, { __voiceStressTracks: tracks })
    })
}

async function endedTrackState(page: Page) {
    return page.evaluate(() => {
        const tracks =
            (window as Window & { __voiceStressTracks?: MediaStreamTrack[] }).__voiceStressTracks ?? []
        return {
            total: tracks.length,
            active: tracks.filter((track) => track.readyState !== 'ended').length,
            states: tracks.map((track) => track.readyState),
        }
    })
}

async function samplePerformance(
    cdp: CDPSession,
    samples: PerformanceSample[],
    cycle: number,
    previous: { wall: number; task: number | null },
) {
    const [heap, performance] = await Promise.all([
        cdp.send('Runtime.getHeapUsage'),
        cdp.send('Performance.getMetrics'),
    ])
    const taskMetric = performance.metrics.find((metric) => metric.name === 'TaskDuration')
    const wall = Date.now()
    const task = taskMetric ? taskMetric.value : null
    const wallDelta = wall - previous.wall
    const taskDelta = task !== null && previous.task !== null ? task - previous.task : null
    const row: PerformanceSample = {
        cycle,
        wall_ms: wall,
        heap_used_bytes: heap.usedSize,
        heap_total_bytes: heap.totalSize,
        task_duration_ms: task === null ? null : Math.round(task * 1000),
        cpu_percent:
            taskDelta === null || wallDelta <= 0
                ? null
                : Number(((taskDelta * 1000 * 100) / wallDelta).toFixed(2)),
    }
    samples.push(row)
    if (samples.length > 200) samples.shift()
    previous.wall = wall
    previous.task = task
}

async function recordAndReview(page: Page, field: Locator, timeout = 45_000) {
    await trigger(field).click()
    await expect(action(page, 'stop')).toBeVisible({ timeout })
    const recordingStarted = Date.now()
    await expect(page.locator('.fvi-partial')).toHaveText(/الم|الما|المي/, { timeout })
    await page.waitForTimeout(Math.max(0, recordMilliseconds - (Date.now() - recordingStarted)))
    await action(page, 'stop').click()
    await expect(review(page)).toHaveValue(/\p{Script=Arabic}/u, { timeout })
    const transcript = await review(page).inputValue()
    expect(transcript).toMatch(/الم[اي]+س/)
    return transcript
}

test(`${cycles} consecutive local recordings stay bounded and clean up tracks`, async ({
    page,
    context,
    browser,
}, testInfo) => {
    test.setTimeout(Math.min(1_800_000, (maxSeconds + 30) * 1000))
    const startedAt = Date.now()
    const deadline = startedAt + maxSeconds * 1000
    const workers: string[] = []
    const externalRequests: string[] = []
    const performanceSamples: PerformanceSample[] = []
    const errors: string[] = []
    const configuredBaseURL = String(
        testInfo.project.use.baseURL || process.env.DEMO_URL || 'http://127.0.0.1:8137',
    )
    const localOrigin = new URL(configuredBaseURL).origin
    page.on('worker', (worker) => workers.push(worker.url()))
    page.on('request', (request) => {
        if (/^https?:/.test(request.url()) && new URL(request.url()).origin !== localOrigin) {
            externalRequests.push(request.method() + ' ' + new URL(request.url()).origin)
        }
    })
    page.on('pageerror', (error) => errors.push(error.message))

    await installTrackObserver(page)
    await load(page)
    const cdp = await context.newCDPSession(page)
    await cdp.send('Performance.enable')
    const previous = { wall: Date.now(), task: null as number | null }
    await samplePerformance(cdp, performanceSamples, 0, previous)

    const field = input(page, 'title')
    await field.fill('')
    await setReviewMode(field)
    let maxActiveTracks = 0
    let completed = 0
    for (let cycle = 1; cycle <= cycles; cycle++) {
        if (Date.now() > deadline) throw new Error(`stress deadline exceeded after ${completed} cycles`)
        await recordAndReview(page, field)
        await action(page, 'cancel').click()
        await expect(inlineSurface(page)).toHaveCount(0)
        await expect(field).toHaveValue('')
        const tracks = await endedTrackState(page)
        maxActiveTracks = Math.max(maxActiveTracks, tracks.active)
        expect(tracks.total, `one microphone track should be created per cycle ${cycle}`).toBe(cycle)
        expect(tracks.active, `active microphone tracks after cycle ${cycle}`).toBe(0)
        completed = cycle
        if (cycle % sampleEvery === 0 || cycle === cycles)
            await samplePerformance(cdp, performanceSamples, cycle, previous)
    }

    expect(externalRequests).toEqual([])
    expect(errors).toEqual([])
    expect(maxActiveTracks).toBe(0)
    expect(workers, 'one recognition worker should be reused').toHaveLength(1)
    expect(page.workers().length, 'at most one recognition worker should remain active').toBeLessThanOrEqual(
        1,
    )

    const summary = {
        browser: browser.version(),
        cycles: completed,
        configured_cycles: cycles,
        elapsed_ms: Date.now() - startedAt,
        worker_events: workers.length,
        unique_worker_urls: new Set(workers).size,
        active_tracks_after_last_cycle: (await endedTrackState(page)).active,
        track_count_after_last_cycle: (await endedTrackState(page)).total,
        max_active_tracks: maxActiveTracks,
        performance_samples: performanceSamples.length,
        max_heap_used_bytes: Math.max(...performanceSamples.map((sample) => sample.heap_used_bytes)),
        max_cpu_percent_sample: Math.max(
            0,
            ...performanceSamples.flatMap((sample) =>
                sample.cpu_percent === null ? [] : [sample.cpu_percent],
            ),
        ),
        external_request_count: externalRequests.length,
    }
    console.log('VOICE_STRESS_SUMMARY ' + JSON.stringify(summary))

    await page.goto('about:blank')
    await expect.poll(() => page.workers().length).toBe(0)
})

test('optional full 180-second real-time capture reaches the configured duration and releases resources', async ({
    page,
    browser,
}) => {
    test.skip(!longRun, 'Set VOICE_STRESS_LONG=1 to run the 180-second capture.')
    test.setTimeout(Math.max(300_000, (maxSeconds + 30) * 1000))

    const startedAt = Date.now()
    await installTrackObserver(page)
    await load(page)
    const field = input(page, 'comments')
    const options = JSON.parse(
        (await field.locator('xpath=ancestor::*[@data-voice-input][1]').getAttribute('data-voice-input')) ??
            '{}',
    )
    expect(options.maxDuration, 'the demo field must allow the requested 180 seconds').toBe(180)
    await field.fill('')
    await trigger(field).click()
    await expect(action(page, 'stop')).toBeVisible({ timeout: 45_000 })
    await expect(review(page)).toHaveValue(/\p{Script=Arabic}/u, { timeout: 245_000 })
    const elapsed = Date.now() - startedAt
    expect(elapsed).toBeGreaterThanOrEqual(170_000)
    expect((await endedTrackState(page)).active).toBe(0)
    await action(page, 'cancel').click()

    console.log(
        'VOICE_STRESS_LONG_SUMMARY ' +
            JSON.stringify({
                browser: browser.version(),
                elapsed_ms: elapsed,
                configured_seconds: 180,
                active_tracks_after_review: (await endedTrackState(page)).active,
                workers_after_review: page.workers().length,
            }),
    )
})
