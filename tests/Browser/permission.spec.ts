import { test, expect } from '@playwright/test'

test('permission denial leaves manual entry available', async ({ page }) => {
    // A real browser permission denial, even on machines with microphone access.
    await page.route('**/voice-input', async (route) => {
        const response = await route.fetch()
        await route.fulfill({
            response,
            headers: { ...response.headers(), 'permissions-policy': 'microphone=()' },
        })
    })
    await page.goto('/voice-input')
    await page.locator('[data-voice-trigger]').first().click()
    await expect(page.locator('.fvi-warning')).toContainText('لم يُسمح')
    await page.keyboard.press('Escape')
    const field = page.locator('[id="form.title"]')
    await field.fill('كتابة يدوية')
    await expect(field).toHaveValue('كتابة يدوية')
})
