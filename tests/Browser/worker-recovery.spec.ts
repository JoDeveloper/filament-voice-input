import { expect, test } from '@playwright/test'
import { setReviewMode } from './inline'

test('after an idle worker crash, the next recording reloads the verified cache offline', async ({
    page,
    context,
}) => {
    await page.addInitScript(() => {
        const workers: Worker[] = []
        window.Worker = class extends Worker {
            constructor(url: string | URL, options?: WorkerOptions) {
                super(url, options)
                if (String(url).startsWith('blob:')) workers.push(this)
            }
        }
        Object.assign(window, {
            simulateIdleCrash: () => {
                const worker = workers.at(-1)!
                worker.terminate()
                worker.dispatchEvent(new ErrorEvent('error', { message: 'test idle worker failure' }))
            },
        })
    })
    const launched: string[] = []
    page.on('worker', (worker) => launched.push(worker.url()))
    await page.goto('/voice-input')
    const field = page.locator('[id="form.title"]').first()
    const trigger = field.locator('xpath=ancestor::*[@data-voice-input][1]').locator('[data-voice-trigger]')
    await setReviewMode(field)
    const before = await field.inputValue()
    for (let attempt = 1; attempt <= 2; attempt++) {
        await trigger.click()
        await expect.poll(() => launched.length).toBe(attempt)
        const stop = page.locator('[data-voice-action="stop"]')
        await expect(stop).toBeVisible()
        const start = Date.now()
        await expect(page.locator('.fvi-partial')).toHaveText(/الم/)
        // Let the complete 1.262-second fixture reach the recognizer.
        await page.waitForTimeout(Math.max(0, 1850 - (Date.now() - start)))
        await stop.click()
        await expect(page.locator('.fvi-inline .fvi-transcript')).toHaveValue(/الم[اي]+س/)
        await page.locator('[data-voice-action="cancel"]').click()
        await expect(field).toHaveValue(before)
        if (attempt === 1) {
            await context.setOffline(true)
            await page.evaluate(() => (window as Window & { simulateIdleCrash(): void }).simulateIdleCrash())
        }
    }
    expect(new Set(launched).size).toBe(2)
    await context.setOffline(false)
})
