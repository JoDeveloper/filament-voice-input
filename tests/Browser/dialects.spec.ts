import { expect, test } from '@playwright/test'
import { expectInlineRecording } from './inline'

test('switches from Sudanese to Gulf Arabic without fetching a second model', async ({ page }) => {
    const requests: string[] = []
    page.on('request', (request) => {
        if (new URL(request.url()).pathname.endsWith('/ar.tzf.gz')) requests.push(request.url())
    })
    await page.goto('/voice-input')
    const field = page.locator('[id="form.field_report"]')
    const button = field.locator('xpath=ancestor::*[@data-voice-input][1]').locator('[data-voice-trigger]')
    const action = (name: string) => page.locator(`[data-voice-action="${name}"]`)
    const original = await field.inputValue()
    for (const [locale, label] of [
        ['ar-SD', 'العربية السودانية'],
        ['ar-Gulf', 'العربية الخليجية'],
    ]) {
        await button.click()
        const picker = page.locator('.fvi-inline select')
        await expect(picker.locator('option')).toHaveText([
            'العربية',
            'العربية الخليجية',
            'العربية السودانية',
        ])
        await picker.selectOption(locale)
        await action('startNow').click()
        await expectInlineRecording(page)
        await expect(page.locator('.fvi-language')).toHaveText(label)
        const recordingStarted = Date.now()
        await expect(page.locator('.fvi-time')).toHaveText('00:01')
        await page.waitForTimeout(Math.max(0, 1850 - (Date.now() - recordingStarted)))
        await action('stop').click()
        const review = page.locator('.fvi-inline .fvi-transcript')
        await expect(review).toHaveValue(/الم[اي]+س/u)
        await review.fill(locale === 'ar-SD' ? 'رقم الحوالة صفر صفر اتنين تمانية' : 'العدد ثلاثطاش ألف')
        await action('replaceNumber').click()
        await expect(review).toHaveValue(locale === 'ar-SD' ? 'رقم الحوالة 0028' : 'العدد 13000')
        await action('cancel').click()
        await expect(field).toHaveValue(original)
    }
    expect(requests).toHaveLength(1)
})
