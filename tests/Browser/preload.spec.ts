import { expect, test, type Page } from '@playwright/test'

type Probe = Window & {
    prepared: boolean
    requested: number
    workersCreated: number
    workersStopped: number
}

async function preload(page: Page, privacyMode = false, idleTimeout = 60) {
    await page.addInitScript(
        ({ privacyMode, idleTimeout }) => {
            const state = window as unknown as Probe
            state.workersCreated = state.workersStopped = state.requested = 0
            const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
            navigator.mediaDevices.getUserMedia = (...args) => {
                state.requested++
                return get(...args)
            }
            window.Worker = class extends Worker {
                constructor(url: string | URL, options?: WorkerOptions) {
                    super(url, options)
                    state.workersCreated++
                    this.addEventListener('message', ({ data }) => {
                        if (data.type === 'ready') state.prepared = true
                    })
                }
                override terminate() {
                    state.workersStopped++
                    super.terminate()
                }
            }
            document.addEventListener(
                'DOMContentLoaded',
                () => {
                    const host = document
                        .getElementById('form.title')!
                        .closest<HTMLElement>('[data-voice-input]')!
                    host.dataset.voiceInput = JSON.stringify({
                        ...JSON.parse(host.dataset.voiceInput!),
                        preload: true,
                        privacyMode,
                        idleTimeout,
                    })
                },
                { once: true },
            )
        },
        { privacyMode, idleTimeout },
    )
    await page.goto('/voice-input')
}

const counts = (page: Page) =>
    page.evaluate(() => {
        const state = window as unknown as Probe
        return [state.workersCreated, state.requested, state.workersStopped]
    })

test('opt-in preload prepares one verified worker and never opens the microphone before a click', async ({
    page,
}) => {
    await preload(page)
    await page.waitForFunction(() => (window as unknown as Probe).prepared, null, { timeout: 10000 })
    expect(await counts(page)).toEqual([1, 0, 0])
    await page.context().setOffline(true)
    const host = page.locator('[id="form.title"]').first().locator('xpath=ancestor::*[@data-voice-input][1]')
    await host.locator('[data-voice-trigger]').click()
    await expect(page.locator('.fvi-partial')).toHaveText(/الم|المي/)
    expect(await counts(page)).toEqual([1, 1, 0])
    await page.locator('[data-voice-action="cancel"]').click()
    await expect.poll(() => counts(page)).toEqual([1, 1, 1])
})

test('unused preloaded workers expire and privacy mode only prepares model files', async ({ page }) => {
    await preload(page, false, 1)
    await expect.poll(() => counts(page)).toEqual([1, 0, 1])
    const privatePage = await page.context().newPage()
    await preload(privatePage, true)
    await privatePage.waitForFunction(async () => {
        for (const name of await caches.keys()) {
            if (name.includes('-pending-')) continue
            const keys = await (await caches.open(name)).keys()
            if (keys.some((key) => key.url.includes('__voice_input_cache_marker__'))) return true
        }
        return false
    })
    expect(await counts(privatePage)).toEqual([0, 0, 0])
})
