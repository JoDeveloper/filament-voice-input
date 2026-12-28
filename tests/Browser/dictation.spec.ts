import { expect, test } from '@playwright/test'

test('ordinary voice inputs discard live text on cancel or manual typing', async ({ page }) => {
    const lang = process.env.VOICE_PRO_LANGUAGE === 'ar' ? 'ar' : 'en'
    await page.goto('/voice-to-form?lang=' + lang)
    const field = page.locator('[data-voice-form-target=name]')
    await field.fill('Original')
    await field.evaluate((node, language) => {
        const wrapper = node.closest<HTMLElement>('.fi-input-wrp')!
        wrapper.dataset.voiceInput = JSON.stringify({ language, languages: [language] })
        node.addEventListener('voice-input:partial', (event) => {
            node.setAttribute('data-event', JSON.stringify((event as CustomEvent).detail))
        })
    }, lang)
    const trigger = page.locator('.fi-input-wrp').filter({ has: field }).locator('[data-voice-trigger]')
    for (const cancel of [true, false]) {
        await trigger.click()
        const partial = page.locator('.fvi-preview-input .fvi-partial')
        await expect(partial).toBeAttached({ timeout: 15000 })
        if (process.env.VOICE_PRO_WAV) {
            await expect(partial).toHaveText(/\S/u)
            await expect(field).toHaveAttribute('data-event', /^\{"length":\d+\}$/)
        }
        await expect(field).toHaveValue('Original')
        await field.focus()
        if (cancel) await field.press('Escape')
        else {
            await field.press('End')
            await page.keyboard.insertText('!')
        }
        await expect(page.locator('.fvi-inline,.fvi-preview,.fvi-preview-source,.fvi-spoken')).toHaveCount(0)
        await expect(field).toHaveValue(cancel ? 'Original' : 'Original!')
    }
})

// Local regression recordings are not shipped. See README for the two synthetic inputs.
if (process.env.VOICE_PRO_WAV) {
    const lang = process.env.VOICE_PRO_LANGUAGE === 'ar' ? 'ar' : 'en'
    test('dictate a product in ' + lang + ' through the local TinyASR engine', async ({ page }) => {
        const unexpected: string[] = []
        await page.goto('/voice-to-form?lang=' + lang)
        const origin = new URL(page.url()).origin
        page.on('request', (req) => {
            const url = new URL(req.url())
            if (url.protocol.startsWith('http') && (req.method() !== 'GET' || url.origin !== origin))
                unexpected.push(url.pathname)
        })
        await page.locator('[data-voice-trigger]').click()
        await expect(page.locator('.fvi-inline select')).toHaveValue(lang)
        await page.locator('[data-voice-action=startNow]').click()
        const stop = page.locator('[data-voice-action=stop]')
        await expect(stop).toBeVisible({ timeout: 15000 })
        // Play the whole phrase, stopping before Chromium loops the test WAV.
        const start = Date.now()
        await expect(page.locator('.fvi-preview .fvi-partial')).toHaveText(/\S/u, { timeout: 6500 })
        await expect(page.locator('[data-vtf-draft]')).toHaveValue('')
        await expect(page.locator('[data-voice-form-target=name]')).toHaveValue('')
        await page.waitForTimeout(Math.max(0, 6800 - (Date.now() - start)))
        await stop.click()
        const insert = page.locator('[data-voice-action=insert], [data-voice-action=replaceSelection]')
        await expect(insert.or(page.locator('[data-vtf-apply]:visible'))).toBeVisible({ timeout: 15000 })
        if (await insert.isVisible()) await insert.click()
        await expect(page.locator('.fvi-preview')).toHaveCount(0)
        await expect(page.locator('[data-vtf-results] input')).toHaveCount(3)
        await expect(page.locator('[data-voice-form-target=name]')).toHaveValue('')
        await page.locator('[data-vtf-apply]').click()
        await expect(page.locator('[data-voice-form-target=name]')).toHaveValue(
            lang === 'ar' ? /قلم أزرق/ : /blue pen/i,
        )
        await expect(page.locator('[data-voice-form-target=price]')).toHaveValue('5')
        await expect(page.locator('[data-voice-form-target=quantity]')).toHaveValue('20')
        expect(unexpected).toEqual([])
    })
}

// When testing the next free package locally, simulate navigating away from a
// Pro-enabled panel while the script is still resident in the browser.
if (process.env.VOICE_PRO_WAV && process.env.VOICE_PRO_TEST_CORE) {
    test('the same core outside a Pro panel only shows the final transcript', async ({ page }) => {
        const lang = process.env.VOICE_PRO_LANGUAGE === 'ar' ? 'ar' : 'en'
        await page.goto('/voice-to-form?lang=' + lang)
        await page.locator('template[data-voice-input-pro]').evaluate((node) => node.remove())
        await page.locator('[data-voice-trigger]').click()
        await page.locator('[data-voice-action=startNow]').click()
        const stop = page.locator('[data-voice-action=stop]')
        await expect(stop).toBeVisible({ timeout: 15000 })
        await page.waitForTimeout(6800)
        await expect(page.locator('.fvi-partial,.fvi-preview,.fvi-spoken')).toHaveCount(0)
        await expect(page.locator('[data-vtf-draft]')).toHaveValue('')
        await stop.click()
        await expect(page.locator('.fvi-transcript')).toHaveValue(lang === 'ar' ? /قلم/ : /blue pen/i)
    })
}
