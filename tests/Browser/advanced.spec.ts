import { expect, test, type Locator, type Page } from '@playwright/test'
import { expectInlineRecording } from './inline'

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

async function record(page: Page, control: Locator): Promise<void> {
    await control.fill('')
    await trigger(control).click()
    await expectInlineRecording(page)
    const recordingStarted = Date.now()
    await expect(page.locator('.fvi-time')).toHaveText('00:01')
    // The fixture is 1.262 s long. The padded fake microphone keeps the stream alive
    // long enough for TinyASR to emit its final commit before stop is clicked.
    await page.waitForTimeout(Math.max(0, 1850 - (Date.now() - recordingStarted)))
    await action(page, 'stop').click()
    await expect(review(page)).toHaveValue(/\p{Script=Arabic}/u)
}

test('advanced nested repeater, builder, tabs and slide-over use real TinyASR audio', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await load(page)

    const advanced = page.locator('section.fi-section').filter({ hasText: 'حالات متقدمة' }).first()
    const collapse = advanced.locator('.fi-section-collapse-btn')
    await expect(collapse).toHaveAttribute('aria-expanded', 'false')
    await collapse.click()
    await expect(collapse).toHaveAttribute('aria-expanded', 'true')

    const groupHeading = advanced.locator('input[id^="form.advanced_items."][id$=".heading"]').first()
    await expect(groupHeading).toBeVisible()
    await record(page, groupHeading)
    await review(page).fill('مجموعة صوتية')
    await action(page, 'insert').click()
    await expect(groupHeading).toHaveValue('مجموعة صوتية')

    const nestedItem = advanced.locator('textarea[id^="form.advanced_items."][id$=".text"]').first()
    await expect(nestedItem).toBeVisible()
    await record(page, nestedItem)
    await review(page).fill('بند صوتي متداخل')
    await action(page, 'insert').click()
    await expect(nestedItem).toHaveValue('بند صوتي متداخل')
    await advanced.getByText('إضافة بند', { exact: true }).first().click()
    await expect(advanced.locator('textarea[id^="form.advanced_items."][id$=".text"]')).toHaveCount(2)

    await advanced.getByText('إضافة كتلة', { exact: true }).click()
    await expect(page.getByText('فقرة صوتية', { exact: true })).toBeVisible()
    await page.getByText('فقرة صوتية', { exact: true }).click()
    const paragraph = advanced.locator('textarea[id^="form.advanced_blocks."]').first()
    await expect(paragraph).toBeVisible()
    await record(page, paragraph)
    await review(page).fill('فقرة من Builder')
    await action(page, 'insert').click()
    await expect(paragraph).toHaveValue('فقرة من Builder')

    await advanced.getByText('ملخص متقدم', { exact: true }).click()
    const summary = field(page, 'form.advanced_summary')
    await expect(summary).toBeVisible()
    await record(page, summary)
    await review(page).fill('ملخص داخل علامات التبويب')
    await action(page, 'insert').click()
    await expect(summary).toHaveValue('ملخص داخل علامات التبويب')

    await advanced.getByText('فتح الشريحة الجانبية', { exact: true }).click()
    await expect(page.getByText('ملاحظة في شريحة جانبية', { exact: true })).toBeVisible()
    const slideNote = page.locator('textarea[id$=".slide_note"]').last()
    await expect(slideNote).toBeVisible()
    await record(page, slideNote)
    await review(page).fill('ملاحظة من الشريحة الجانبية')
    await action(page, 'insert').click()
    await expect(slideNote).toHaveValue('ملاحظة من الشريحة الجانبية')
    await page.keyboard.press('Escape')

    expect(errors).toEqual([])
})
