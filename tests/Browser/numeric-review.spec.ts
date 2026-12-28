import { expect, test, type Locator, type Page } from '@playwright/test'
import { expectInlineRecording, inlineSurface } from './inline'

const field = (page: Page) => page.locator('[id="form.comments"]').first()
const trigger = (target: Locator) =>
    target.locator('xpath=ancestor::*[@data-voice-input][1]').locator('[data-voice-trigger]')
const action = (page: Page, name: string) => page.locator('[data-voice-action="' + name + '"]')

test('numeric transcripts force review before auto insertion', async ({ page }) => {
    await page.goto('/voice-input')
    const target = field(page)
    await target.fill('نص أصلي')

    await page.evaluate(() => {
        const api = window.FilamentVoiceInput
        if (!api) throw new Error('FilamentVoiceInput is unavailable')
        api.processors.add((text) => text + ' رقم ١٢٣٤٥ وقيمة 150 ألف')
    })

    // This field is configured for append insertion. Turn off the normal
    // review preference so the numeric safety branch is the only reason the
    // review screen remains open.
    const host = target.locator('xpath=ancestor::*[@data-voice-input][1]')
    await host.evaluate((node) => {
        const options = JSON.parse(node.getAttribute('data-voice-input') ?? '{}') as Record<string, unknown>
        options.reviewBeforeInsert = false
        node.setAttribute('data-voice-input', JSON.stringify(options))
    })
    await expect(trigger(target)).toBeVisible()
    await trigger(target).click()
    await expectInlineRecording(page)
    await expect(page.locator('.fvi-partial')).toHaveText(/\p{Script=Arabic}/u)
    await expect(page.locator('.fvi-time')).toHaveText('00:01')
    await action(page, 'stop').click()

    const review = page.locator('.fvi-inline .fvi-transcript')
    await expect(review).toHaveValue(/١٢٣٤٥/)
    await expect(inlineSurface(page)).toHaveAttribute('data-numeric-review', 'true')
    await expect(page.locator('.fvi-warning')).toContainText('الأرقام')
    await expect(target).toHaveValue('نص أصلي')

    const spokenAmount = page.locator('[data-voice-action="replaceNumber"]').filter({ hasText: '150 ألف' })
    await expect(spokenAmount).toBeVisible()
    await expect(spokenAmount).toContainText('150000')
    await spokenAmount.click()
    await expect(review).toHaveValue(/150000/)

    await action(page, 'insert').click()
    await expect(target).toHaveValue(/نص أصلي.*١٢٣٤٥.*150000/)
})

test('a conflicting acoustic reading requires review and keeps the first reading restorable', async ({
    page,
}) => {
    await page.addInitScript(() => {
        // Inject a conflict only at the worker message boundary. Audio, capture,
        // transport, rendering and insertion all use the demo's real code.
        window.Worker = class extends Worker {
            constructor(url: string | URL, options?: WorkerOptions) {
                super(url, options)
                this.addEventListener('message', (event) => {
                    const data = event.data
                    if (data.type === 'stopped')
                        data.events = [
                            {
                                type: 'replace',
                                words: [{ text: 'رقم' }, { text: '50876.', originalText: '5076.' }],
                            },
                        ]
                })
            }
        }
    })
    await page.goto('/voice-input')
    const target = field(page)
    await target.fill('قبل')
    const host = target.locator('xpath=ancestor::*[@data-voice-input][1]')
    await host.evaluate((node) => {
        const options = JSON.parse(node.getAttribute('data-voice-input') ?? '{}')
        options.reviewBeforeInsert = false
        options.language = 'ar-SA'
        options.languages = ['ar-SA']
        node.setAttribute('data-voice-input', JSON.stringify(options))
    })
    await trigger(target).click()
    await expectInlineRecording(page)
    await expect(page.locator('.fvi-partial')).toHaveText(/الم/)
    await action(page, 'stop').click()
    await expect(page.locator('.fvi-inline .fvi-transcript')).toHaveValue('رقم 50876.')
    await expect(page.locator('.fvi-inline .fvi-recognition-reading')).toHaveText('رقم 5076.')
    await expect(target).toHaveValue('قبل')
    await action(page, 'restore').click()
    await expect(page.locator('.fvi-inline .fvi-transcript')).toHaveValue('رقم 5076.')
    await action(page, 'insert').click()
    await expect(target).toHaveValue(/قبل.*5076\./)
})
