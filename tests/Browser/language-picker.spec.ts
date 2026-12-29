import { expect, test } from '@playwright/test'

test('offers only Arabic and English in the language picker', async ({ page }) => {
    await page.goto('/voice-input')
    const field = page.locator('[id="form.field_report"]')
    const button = field.locator('xpath=ancestor::*[@data-voice-input][1]').locator('[data-voice-trigger]')
    await button.click()

    const picker = page.locator('.fvi-inline select')
    await expect(picker.locator('option')).toHaveText(['العربية', 'الإنجليزية'])
    await expect(picker).toHaveValue('ar')
    await page.locator('[data-voice-action="cancel"]').click()
})

test('combines repeated language choices from older field settings', async ({ page }) => {
    await page.goto('/voice-input')
    const host = page.locator('[id="form.field_report"]').locator('xpath=ancestor::*[@data-voice-input][1]')
    const button = host.locator('[data-voice-trigger]')
    await expect(button).toBeVisible()
    await host.evaluate((element) => {
        const settings = JSON.parse(element.getAttribute('data-voice-input')!)
        settings.language = 'AR_XX'
        settings.languages = ['ar-XX', 'ar', 'en-US', 'en']
        settings.tooltip = 'Updated field'
        element.setAttribute('data-voice-input', JSON.stringify(settings))
    })
    await expect(button).toHaveAttribute('title', 'Updated field')
    await button.click()
    const picker = page.locator('.fvi-inline select')
    await expect(picker.locator('option')).toHaveText(['العربية', 'الإنجليزية'])
    await expect(picker).toHaveValue('ar')
    await page.locator('[data-voice-action="cancel"]').click()
})
