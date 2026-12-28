import { expect, type Locator, type Page } from '@playwright/test'

/**
 * The inline voice surface is attached to the field while recording or
 * reviewing. A field's data attribute is the public boundary used by the
 * mount observer, so tests can opt into an editable review without relying on
 * a particular Filament fixture field.
 */
export const inlineSurface = (page: Page) => page.locator('.fvi-inline')

export async function setReviewMode(field: Locator, enabled = true): Promise<void> {
    await field.evaluate((node, reviewBeforeInsert) => {
        const host = node.closest<HTMLElement>('[data-voice-input]')
        const raw = host?.dataset.voiceInput
        if (!host || !raw) throw new Error('Voice field options are missing.')
        const options = JSON.parse(raw) as Record<string, unknown>
        options.reviewBeforeInsert = reviewBeforeInsert
        host.dataset.voiceInput = JSON.stringify(options)
    }, enabled)
    const trigger = field
        .locator('xpath=ancestor-or-self::*[@data-voice-input][1]')
        .locator('[data-voice-trigger]')
        .or(
            field
                .locator(
                    'xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " fi-input-wrp ")][1]',
                )
                .locator('[data-voice-trigger]'),
        )
        .or(field.locator('xpath=following-sibling::*[@data-voice-trigger][1]'))
        .first()
    await expect(trigger).toBeVisible()
}

export async function expectInlineRecording(page: Page): Promise<void> {
    // Single-line inputs place the stop control in the Filament input wrapper.
    // Textareas place the same control in their inline footer.
    await expect(page.locator('[data-voice-action="stop"]')).toBeVisible()
}
