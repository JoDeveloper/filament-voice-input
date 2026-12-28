import { expect, test, type Page } from '@playwright/test'
import { setReviewMode } from './inline'

const field = (page: Page) => page.locator('[id="form.title"]').first()
const trigger = (page: Page) =>
    field(page).locator('xpath=ancestor::*[@data-voice-input][1]').locator('[data-voice-trigger]')
const action = (page: Page, name: string) => page.locator('[data-voice-action="' + name + '"]')

async function recordAndInsert(page: Page): Promise<string> {
    const input = field(page)
    await input.fill('')
    await setReviewMode(input)
    await trigger(page).click()
    await expect(action(page, 'stop')).toBeVisible()
    // The Playwright fake microphone replays the CC0 fixture followed by a
    // quiet tail. Wait for a real local hypothesis instead of guessing a
    // playback duration.
    await expect(page.locator('.fvi-partial')).toHaveText(/\p{Script=Arabic}/u)
    await expect(page.locator('.fvi-time')).toHaveText('00:01')
    await action(page, 'stop').click()
    const review = page.locator('.fvi-inline .fvi-transcript')
    await expect(review).toHaveValue(/\p{Script=Arabic}/u)
    const text = await review.inputValue()
    await action(page, 'insert').click()
    await expect(input).toHaveValue(text)
    return text
}

test('undo is allowed for the original field and blocked after a same-value Livewire rebind', async ({
    page,
}) => {
    await page.goto('/voice-input')
    await expect(trigger(page)).toBeVisible()

    // The ordinary path still restores the exact original value.
    const first = await recordAndInsert(page)
    await action(page, 'undo').click()
    await expect(field(page)).toHaveValue('')

    // Insert again, then mutate a Livewire identity attribute on the same DOM
    // node. Its value stays the same, but it now represents a new field.
    const second = await recordAndInsert(page)
    await field(page).evaluate((node) => {
        const wrapper = node.parentElement
        if (!wrapper) throw new Error('field wrapper missing')
        wrapper.setAttribute('wire:key', 'voice-rebound-field')
    })
    await expect(field(page)).toHaveValue(second)
    await action(page, 'undo').click()
    await expect(field(page)).toHaveValue(second)
    expect(first).toMatch(/\p{Script=Arabic}/u)
})
