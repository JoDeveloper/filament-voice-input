import { expect, test, type Locator, type Page } from '@playwright/test'
import { setReviewMode } from './inline'

const voiceTrigger = (field: Locator) =>
    field
        .locator('xpath=ancestor::*[@data-voice-input][1]')
        .locator('[data-voice-trigger]')
        .or(
            field
                .locator(
                    'xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " fi-input-wrp ")][1]',
                )
                .locator('[data-voice-trigger]'),
        )
        .or(field.locator('xpath=following-sibling::*[@data-voice-trigger][1]'))

const attachVoice = async (field: Locator): Promise<void> => {
    await field.evaluate((node) => {
        const attach = window.FilamentVoiceInput?.attach
        if (!attach) throw new Error('FilamentVoiceInput.attach is unavailable')
        attach(node as HTMLElement)
    })
}

async function dictate(page: Page, field: Locator) {
    await setReviewMode(field)
    await field.fill('')
    await voiceTrigger(field).click()
    await expect(page.locator('[data-voice-action="stop"]')).toBeVisible()
    const recordingStarted = Date.now()
    await expect(page.locator('.fvi-time')).toHaveText('00:01')
    await page.waitForTimeout(Math.max(0, 1850 - (Date.now() - recordingStarted)))
    await page.locator('[data-voice-action="stop"]').click()
    const transcript = page.locator('.fvi-inline .fvi-transcript')
    await expect(transcript).toHaveValue(/الم[اي]+س/)
    const recognized = await transcript.inputValue()
    await page.locator('[data-voice-action="insert"]').click()
    await expect(field).toHaveValue(recognized)
}

test.describe('Filament public resource integrations', () => {
    test('renders voice controls on resource create and edit forms', async ({ page }) => {
        const create = await page.goto('/voice-fixtures/create')
        expect(create?.status()).toBe(200)

        const createFields = page.locator('[data-voice-input] input, [data-voice-input] textarea')
        await expect(createFields).toHaveCount(3)
        await expect(createFields.nth(0)).toBeEditable()
        await expect(voiceTrigger(createFields.nth(0))).toBeVisible()
        await dictate(page, createFields.nth(0))

        const edit = await page.goto('/voice-fixtures/1/edit')
        expect(edit?.status()).toBe(200)
        const editFields = page.locator('[data-voice-input] input, [data-voice-input] textarea')
        await expect(editFields).toHaveCount(3)
        await expect(voiceTrigger(editFields.nth(1))).toBeVisible()
        await dictate(page, editFields.nth(1))
    })

    test('keeps the relation-manager form voice-enabled', async ({ page }) => {
        const response = await page.goto('/voice-fixtures/1/edit')
        expect(response?.status()).toBe(200)

        // Filament renders a single relation manager directly below the edit
        // form. Multiple managers would render tabs, so the test accepts the
        // public heading in this isolated fixture.
        await expect(page.getByRole('heading', { name: /ملاحظات العلاقة|Notes/i })).toBeVisible()

        const createNote = page.getByRole('button', { name: /إضافة ملاحظة|Add note/i })
        await expect(createNote).toBeVisible()
        await createNote.click()

        const modalField = page.locator('[role="dialog"] [data-voice-input] textarea').first()
        await expect(modalField).toBeVisible()
        await expect(voiceTrigger(modalField)).toBeVisible()
        await dictate(page, modalField)
    })

    test('supports table action forms, table search and global search attachment', async ({ page }) => {
        const response = await page.goto('/voice-fixtures')
        expect(response?.status()).toBe(200)

        const tableSearch = page.getByRole('searchbox', { name: 'بحث', exact: true }).first()
        await expect(tableSearch).toBeVisible()
        await attachVoice(tableSearch)
        await expect(voiceTrigger(tableSearch)).toBeVisible()
        await dictate(page, tableSearch)
        await page.goto('/voice-fixtures')

        const tableAction = page.getByRole('button', { name: /ملاحظة صوتية|Voice note/i }).first()
        await expect(tableAction).toBeVisible()
        await tableAction.click()
        const actionField = page.locator('[role="dialog"] [data-voice-input] textarea').first()
        await expect(actionField).toBeVisible()
        await expect(voiceTrigger(actionField)).toBeVisible()
        await dictate(page, actionField)
        await page.keyboard.press('Escape')

        const globalSearch = page.getByRole('searchbox', { name: /بحث عام|Global search/i }).first()
        await expect(globalSearch).toBeVisible()
        await attachVoice(globalSearch)
        await expect(voiceTrigger(globalSearch)).toBeVisible()
        await dictate(page, globalSearch)
    })
})
