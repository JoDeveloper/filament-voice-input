import { expect, test, type Locator, type Page } from '@playwright/test'
import { inlineSurface, setReviewMode } from './inline'

test.use({ isMobile: true, hasTouch: true })

const action = (page: Page, id: string) => page.locator(`[data-voice-action="${id}"]`)
const field = (page: Page, id: string) => page.locator(`[id="${id}"]`).first()
const trigger = (control: Locator) =>
    control.locator('xpath=ancestor::*[@data-voice-input][1]').locator('[data-voice-trigger]')
const review = (page: Page) => page.locator('.fvi-inline .fvi-transcript')

async function load(page: Page): Promise<void> {
    const response = await page.goto('/voice-input')
    expect(response?.status()).toBe(200)
    await expect(field(page, 'form.title')).toBeVisible()
    await expect(trigger(field(page, 'form.title'))).toBeVisible()
}

async function noHorizontalOverflow(page: Page): Promise<void> {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
}

test('keeps a 320px Arabic form usable with a 44px touch target', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await load(page)
    await noHorizontalOverflow(page)

    const title = field(page, 'form.title')
    const mic = trigger(title)
    const box = await mic.boundingBox()
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44)
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
    expect(await title.getAttribute('dir')).not.toBe('ltr')

    await title.fill('إدخال يدوي آمن')
    await expect(title).toHaveValue('إدخال يدوي آمن')
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'))
    await expect(mic).toBeVisible()
    await noHorizontalOverflow(page)
})

test('keeps Arabic review editable and focused in short landscape view', async ({ page }) => {
    await page.setViewportSize({ width: 667, height: 375 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await load(page)
    const title = field(page, 'form.title')
    const before = await title.inputValue()
    await setReviewMode(title)
    await trigger(title).click()
    await expect(action(page, 'stop')).toBeVisible()
    const recordingStarted = Date.now()
    await expect(page.locator('.fvi-time')).toHaveText('00:01')
    await page.waitForTimeout(Math.max(0, 1850 - (Date.now() - recordingStarted)))
    await action(page, 'stop').click()

    const transcript = review(page)
    await expect(transcript).toBeVisible()
    await expect(transcript).toBeFocused()
    await transcript.fill('مراجعة صوتية على الهاتف')
    await expect(transcript).toHaveValue('مراجعة صوتية على الهاتف')
    await noHorizontalOverflow(page)

    const dialog = inlineSurface(page)
    const dialogBox = await dialog.boundingBox()
    expect(dialogBox?.height ?? 999).toBeLessThanOrEqual(375)
    expect(await page.locator('.fvi-button').first().evaluate((element) => Number.parseFloat(getComputedStyle(element).transitionDuration))).toBeLessThanOrEqual(0.0001)
    await action(page, 'cancel').click()
    await expect(title).toHaveValue(before)
})

test('preserves normal text entry when microphone APIs are unavailable in both themes', async ({ page }) => {
    await page.addInitScript(() => {
        const mediaDevices = navigator.mediaDevices
        if (mediaDevices) Object.defineProperty(mediaDevices, 'getUserMedia', { configurable: true, value: undefined })
    })
    await page.setViewportSize({ width: 360, height: 640 })

    for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
        await load(page)
        const title = field(page, 'form.title')
        const mic = trigger(title)
        await title.fill(colorScheme === 'dark' ? 'إدخال يدوي داكن' : 'إدخال يدوي فاتح')
        await mic.click()
        await expect(inlineSurface(page)).toHaveCount(0)
        await expect(title).toHaveValue(colorScheme === 'dark' ? 'إدخال يدوي داكن' : 'إدخال يدوي فاتح')
        await noHorizontalOverflow(page)
    }
})
