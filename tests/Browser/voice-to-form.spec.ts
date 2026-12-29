import { test, expect, type Page } from '@playwright/test'

const target = (page: Page, name: string) => page.locator('[data-voice-form-target="' + name + '"]')
const draft = '[data-vtf-draft]'
const apply = '[data-vtf-apply]'
const review = '[data-vtf-review]'
const boxes = '[data-vtf-results] input'

for (const lang of ['en', 'ar']) {
    test('review, confirm and manually submit the ' + lang + ' product form', async ({ page }) => {
        const errors: string[] = []
        page.on('pageerror', (error) => errors.push(error.message))
        const arabic = lang === 'ar'
        await page.setViewportSize(arabic ? { width: 390, height: 844 } : { width: 1220, height: 940 })
        await page.goto('/voice-to-form?lang=' + lang)
        await expect(page.locator('fvi-voice-to-form')).toHaveAttribute('dir', arabic ? 'rtl' : 'ltr')
        await expect(page.locator('[data-voice-trigger]')).toBeVisible()
        const payloads: string[] = []
        page.on('request', (req) => {
            if (req.method() === 'POST') payloads.push(req.postData() ?? '')
        })
        const text = await page.locator('[data-voice-to-form-example]').innerText()
        await page.locator(draft).fill(text)
        await page.locator(review).click()
        await expect(page.locator(boxes)).toHaveCount(4)
        await expect(target(page, 'name')).toHaveValue('')
        await expect(target(page, 'price')).toHaveValue('')
        await expect(target(page, 'quantity')).toHaveValue('')
        expect(payloads).toEqual([])
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
        if (process.env.VOICE_FORM_SCREENSHOTS)
            await page.screenshot({ path: '.work/' + lang + '.png', fullPage: true })
        await page.locator(apply).click()
        const expected = {
            name: arabic ? 'Blue Rose' : 'iPhone 15 Pro',
            price: arabic ? '20' : '3500',
            quantity: arabic ? '3' : '1',
            notes: 'هاتف جديد',
        }
        for (const [key, value] of Object.entries(expected))
            await expect(target(page, key)).toHaveValue(value)
        await expect(page.locator(draft)).toHaveValue('')
        await expect(page.locator('[data-voice-to-form-saved]')).toHaveCount(0)
        expect(payloads).toEqual([])
        await page.locator('form[wire\\:submit="save"] button[type=submit]').click()
        for (const [key, value] of Object.entries(expected))
            await expect(page.locator('[data-saved-field="' + key + '"]')).toHaveText(value)
        expect(payloads.length).toBeGreaterThan(0)
        expect(payloads.join('')).not.toContain(text)
        expect(errors).toEqual([])
    })
}

test('reviews and applies separated numbers from an edited mixed-language draft', async ({ page }) => {
    await page.goto('/voice-to-form?lang=en')
    await page.locator(draft).fill('product name Blue Rose السعر 203 quantity three')
    await page.locator(review).click()
    await expect(page.locator('[data-vtf-results] label')).toHaveCount(3)
    await page.locator(draft).fill('product name Blue Rose السعر عشرون quantity three')
    await page.locator(review).click()

    const rows = page.locator('[data-vtf-results] label')
    await expect(rows).toHaveCount(3)
    await expect(rows.nth(0)).toContainText('Blue Rose')
    await expect(rows.nth(1)).toContainText('20')
    await expect(rows.nth(2)).toContainText('3')
    await page.locator(apply).click()
    await expect(target(page, 'name')).toHaveValue('Blue Rose')
    await expect(target(page, 'price')).toHaveValue('20')
    await expect(target(page, 'quantity')).toHaveValue('3')
})

test('reject stale previews and require explicit opt-in to replace existing values', async ({ page }) => {
    await page.goto('/voice-to-form')
    await target(page, 'name').fill('Keep')
    await page.locator(draft).fill('name Rose price 12.50 quantity 8')
    await page.locator(review).click()
    await expect(page.locator(boxes).first()).not.toBeChecked()
    await target(page, 'quantity').fill('9')
    await page.locator(apply).click()
    await expect(page.locator('[data-vtf-status]')).toContainText('form changed')
    await expect(target(page, 'price')).toHaveValue('')
    await page.locator(review).click()
    await page.locator(boxes).last().check()
    await page.locator(apply).click()
    await expect(target(page, 'quantity')).toHaveValue('8')
    await expect(target(page, 'name')).toHaveValue('Keep')
    await expect(target(page, 'price')).toHaveValue('12.50')
})

test('show issues, support editing and discard, and never interpret markup', async ({ page }) => {
    await page.goto('/voice-to-form')
    await page
        .locator(draft)
        .fill('price ten price five quantity minus three notes okay <img src=x onerror=alert()> end')
    await page.locator(review).click()
    await expect(page.locator('[data-vtf-results]')).toContainText('only once')
    await expect(page.locator('[data-vtf-results]')).toContainText('Check the number')
    await expect(page.locator('[data-vtf-results] img')).toHaveCount(0)
    await page.locator(draft).fill('no matches')
    await expect(page.locator(apply)).toBeHidden()
    await page.locator(review).click()
    await expect(page.locator('[data-vtf-status]')).toContainText('No fields matched')
    await page.locator('[data-vtf-clear]').click()
    await expect(page.locator(draft)).toHaveValue('')
    await expect(target(page, 'notes')).toHaveValue('')
})

test('the sample button only opens review and stays in scope after a Livewire render', async ({ page }) => {
    await page.goto('/voice-to-form')
    await page.locator('.demo-example button').click()
    await expect(page.locator(boxes)).toHaveCount(4)
    await expect(target(page, 'price')).toHaveValue('')
    await page.locator(apply).click()
    await page.getByRole('button', { name: 'Save demo values' }).click()
    await expect(page.locator('[data-voice-to-form-saved]')).toBeVisible()
    await page.locator(draft).fill('quantity five')
    await page.locator(review).click()
    await page.locator(boxes).check()
    await page.locator(apply).click()
    await expect(target(page, 'quantity')).toHaveValue('5')
    await expect(page.locator('[data-saved-field="quantity"]')).toHaveText('1')
})

test('starts Arabic and English together and never applies an offline draft automatically', async ({
    page,
    context,
}) => {
    await page.goto('/voice-to-form')
    await page.locator('[data-voice-trigger]').click()
    await expect(page.locator('.fvi-inline select')).toHaveCount(0)
    await expect(page.locator('.fvi-inline .fvi-language')).toHaveText(/Arabic.*\+.*English/i, {
        timeout: 30000,
    })
    await page.locator('[data-voice-action=cancel]').click()
    await context.setOffline(true)
    await page.locator(draft).fill('name Pen quantity 2')
    await page.locator(review).click()
    await page.locator(apply).click()
    await expect(page.locator('[data-vtf-status]')).toHaveText(/Reconnect/)
    await context.setOffline(false)
    await expect(target(page, 'quantity')).toHaveValue('')
    await page.locator(apply).click()
    await expect(target(page, 'quantity')).toHaveValue('2')
})
