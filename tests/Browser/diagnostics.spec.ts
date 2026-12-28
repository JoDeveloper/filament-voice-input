import { expect, test } from '@playwright/test'

test('diagnostics are deliberate, accessible, and public events do not carry transcript text', async ({ page }) => {
    const requests: string[] = []
    page.on('request', (request) => {
        if (/^https?:/i.test(request.url())) requests.push(`${request.method()} ${request.url()}`)
    })

    await page.addInitScript(() => {
        const media = navigator.mediaDevices
        const original = media?.getUserMedia?.bind(media)
        Object.defineProperty(window, 'voiceMediaCalls', { configurable: true, writable: true, value: 0 })
        if (media && original) {
            Object.defineProperty(media, 'getUserMedia', {
                configurable: true,
                value: async (...args: Parameters<MediaDevices['getUserMedia']>) => {
                    window.voiceMediaCalls += 1
                    return original(...args)
                },
            })
        }
    })

    await page.goto('/voice-input')
    const panel = page.locator('[data-voice-diagnostics="panel"]')
    await expect(panel).toBeVisible()
    await expect(panel.locator('[role="status"][aria-live="polite"]')).toBeVisible()
    await expect(panel.locator('[data-voice-diagnostic="storage"] dd')).not.toHaveText('')
    await expect(panel.locator('[data-voice-action="download"]')).toBeVisible()
    await expect(panel.locator('[data-voice-action="verify"]')).toBeVisible()
    await expect(panel.locator('[data-voice-action="retry"]')).toBeVisible()
    await expect(panel.locator('[data-voice-action="remove"]')).toBeVisible()
    await expect(panel.locator('[data-voice-action="microphone"]')).toBeVisible()
    const languageSelector = panel.locator('[data-voice-action="language"]')
    await expect(languageSelector).toBeVisible()
    await expect(languageSelector.locator('option[value="ar"]')).toHaveCount(1)
    expect(await page.evaluate(() => window.voiceMediaCalls)).toBe(0)

    // Switching diagnostics only verifies the selected cache. It never
    // downloads a second language until the user explicitly presses Download.
    await expect(languageSelector.locator('option[value="en"]')).toHaveCount(1)
    const modelRequests = () => requests.filter((url) => url.includes('.tzf.gz'))
    await languageSelector.selectOption('en')
    await expect(panel.locator('[data-voice-diagnostic="offline"] dd')).toContainText(/Install|ثب/)
    await panel.locator('[data-voice-action="start"]').click()
    await expect(page.locator('.fvi-inline select')).toHaveValue('en')
    await page.locator('.fvi-inline [data-voice-action="cancel"]').click()
    expect(modelRequests()).toHaveLength(0)
    expect(await page.evaluate(() => window.voiceMediaCalls)).toBe(0)
    await languageSelector.selectOption('ar')

    await panel.locator('[data-voice-action="microphone"]').click()
    await expect.poll(() => page.evaluate(() => window.voiceMediaCalls)).toBe(1)
    await expect(panel.locator('[data-voice-diagnostic="microphone"] dd')).toContainText(/مسموح|Allowed|غير متاح|Unavailable/)

    await page.evaluate(() => {
        const field = document.querySelector<HTMLElement>('[id="form.title"]')
        if (!field) throw new Error('title field missing')
        const names = ['ready', 'model-loading', 'model-ready', 'started', 'completed', 'inserted', 'cancelled', 'error']
        const details: Array<{ name: string; detail: unknown }> = []
        const partialEvents = { count: 0 }
        for (const name of names)
            field.addEventListener('voice-input:' + name, (event) => {
                details.push({ name, detail: (event as CustomEvent).detail })
            })
        field.addEventListener('voice-input:partial', () => partialEvents.count++)
        Object.assign(window, { voiceEventDetails: details, voicePartialEvents: partialEvents })
    })

    const field = page.locator('[id="form.title"]')
    await field.fill('')
    await field.locator('xpath=ancestor::*[@data-voice-input][1]').locator('[data-voice-trigger]').click()
    await expect(page.locator('[data-voice-action="stop"]')).toBeVisible()
    const recordingStarted = Date.now()
    await expect(page.locator('.fvi-time')).toHaveText('00:01')
    await page.waitForTimeout(Math.max(0, 1850 - (Date.now() - recordingStarted)))
    await page.locator('[data-voice-action="stop"]').click()
    await expect(field).toHaveValue(/\p{Script=Arabic}/u)
    await expect(page.locator('.fvi-inline .fvi-transcript')).toHaveCount(0)

    const details = await page.evaluate(() => window.voiceEventDetails)
    const partialEvents = await page.evaluate(
        () => (window as Window & { voicePartialEvents?: { count: number } }).voicePartialEvents?.count ?? 0,
    )
    expect(details.length).toBeGreaterThan(0)
    expect(partialEvents).toBe(0)
    expect(JSON.stringify(details)).not.toMatch(/الميس|transcript|samples|pcm|audio/i)
    for (const event of details) {
        expect(Object.keys(event.detail as Record<string, unknown>)).not.toEqual(expect.arrayContaining(['text', 'transcript', 'audio', 'pcm', 'samples', 'words']))
    }
    expect(requests.some((request) => /\.wav|\.webm|audio|transcript/i.test(request))).toBe(false)
})
