import { expect, test, type Locator, type Page } from '@playwright/test'
import { inlineSurface } from './inline'

const action = (page: Page, id: string) => page.locator(`[data-voice-action="${id}"]`)
const field = (page: Page, name: string) => page.locator(`[id="form.${name}"]`).first()
const trigger = (control: Locator) =>
    control.locator('xpath=ancestor::*[@data-voice-input][1]').locator('[data-voice-trigger]')
const dialog = inlineSurface
const review = (page: Page) => page.locator('.fvi-inline .fvi-transcript')

async function installTrackProbe(page: Page): Promise<void> {
    await page.addInitScript(() => {
        const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
        const streams: MediaStream[] = []

        Object.assign(window, {
            voiceStreams: streams,
            endVoiceTrack: () => {
                const track = streams.at(-1)?.getAudioTracks()[0]
                if (!track) throw new Error('No active microphone track.')
                // Chromium's fake track does not emit `ended` when stop() is
                // called by test code. Dispatch the platform event first so
                // AudioCapture follows its device-disconnection path, then
                // let its cleanup call stop() and release the track.
                track.dispatchEvent(new Event('ended'))
            },
        })

        navigator.mediaDevices.getUserMedia = async (constraints) => {
            const stream = await original(constraints)
            streams.push(stream)
            return stream
        }
    })
}

async function tracks(page: Page): Promise<string[]> {
    return page.evaluate(() =>
        ((window as Window & { voiceStreams?: MediaStream[] }).voiceStreams ?? []).flatMap((stream) =>
            stream.getTracks().map((track) => track.readyState),
        ),
    )
}

async function load(page: Page): Promise<void> {
    const response = await page.goto('/voice-input')
    expect(response?.status()).toBe(200)
    await expect(field(page, 'title')).toBeVisible()
    await expect(trigger(field(page, 'title'))).toBeVisible()
}

async function start(page: Page, control: Locator): Promise<void> {
    await trigger(control).click()
    await expect(action(page, 'stop')).toBeVisible()
    await expect(page.locator('.fvi-partial')).toHaveText(/الم|الما|المي/)
}

test('microphone track ending reports interruption and releases the actual device track', async ({
    page,
}) => {
    await installTrackProbe(page)
    await load(page)

    const control = field(page, 'title')
    await control.fill('النص قبل انقطاع الجهاز')
    await start(page, control)
    await page.evaluate(() => (window as Window & { endVoiceTrack: () => void }).endVoiceTrack())

    await expect(dialog(page)).toBeVisible()
    await expect(page.locator('.fvi-warning')).toContainText('انقطع التسجيل')
    await expect(action(page, 'stop')).toHaveCount(0)
    await expect(page.locator('.fvi-inline [data-voice-action="retry"]')).toBeVisible()
    await expect.poll(() => tracks(page)).toEqual(['ended'])
    await expect(control).toHaveValue('النص قبل انقطاع الجهاز')

    await page.locator('.fvi-inline [data-voice-action="retry"]').click()
    await expect(action(page, 'stop')).toBeVisible()
    await action(page, 'cancel').click()
    await expect(dialog(page)).toHaveCount(0)
    await expect.poll(() => tracks(page)).toEqual(['ended', 'ended'])
    await expect(review(page)).toHaveCount(0)
    await expect(control).toHaveValue('النص قبل انقطاع الجهاز')
})

test('rapid cancel and restart leaves no stale dialog, transcript, or live track', async ({ page }) => {
    await installTrackProbe(page)
    // Slow teardown must not block the next user-initiated recording after
    // the old microphone track has stopped. Keep normal audio messages real.
    await page.addInitScript(() => {
        const send = Worker.prototype.postMessage
        Worker.prototype.postMessage = function (this: Worker, message: unknown, ...args: unknown[]) {
            if ((message as { type?: string })?.type === 'cancel') {
                setTimeout(() => Reflect.apply(send, this, [message, ...args]), 1200)
                return
            }
            Reflect.apply(send, this, [message, ...args])
        }
    })
    await load(page)

    const control = field(page, 'comments')
    await control.fill('محتوى محفوظ')
    await start(page, control)
    await action(page, 'cancel').click()
    await expect(dialog(page)).toHaveCount(0)
    await expect(review(page)).toHaveCount(0)
    await expect.poll(() => tracks(page)).toEqual(['ended'])

    await start(page, control)
    await expect(page.locator('.fvi-partial')).toHaveText(/الم|الما|المي/)
    await action(page, 'cancel').click()
    await expect(dialog(page)).toHaveCount(0)
    await expect(page.locator('.fvi-partial')).toHaveCount(0)
    await expect.poll(() => tracks(page)).toEqual(['ended', 'ended'])
    await expect(control).toHaveValue('محتوى محفوظ')
})

test('Livewire navigation and Filament modal closure cancel recording without orphan controls', async ({
    page,
}) => {
    await installTrackProbe(page)
    await load(page)

    const title = field(page, 'title')
    await start(page, title)
    await page.evaluate(() => window.Livewire.navigate('/voice-input?interrupt=navigation'))
    await expect(page).toHaveURL(/interrupt=navigation/)
    await expect(dialog(page)).toHaveCount(0)
    await expect.poll(() => tracks(page)).toEqual(['ended'])
    await expect(page.locator('.fvi-toast')).toHaveCount(0)
    await expect(trigger(field(page, 'title'))).toHaveCount(1)

    const comments = field(page, 'comments')
    await comments.fill('تعليق محفوظ قبل إغلاق النافذة')
    await page.getByText('حقل داخل نافذة منبثقة', { exact: true }).click()
    const modal = page.locator('textarea[id$=".modal_note"]')
    await expect(modal).toBeVisible()
    await start(page, modal)
    await page
        .locator('.fi-modal:has(textarea[id$=".modal_note"]) .fi-modal-close-btn')
        .evaluate((button) => (button as HTMLButtonElement).click())
    await expect(page.locator('textarea[id$=".modal_note"]')).toHaveCount(0)
    await expect(dialog(page)).toHaveCount(0)
    await expect.poll(() => tracks(page)).toEqual(['ended', 'ended'])
    await expect(page.locator('.fvi-partial')).toHaveCount(0)
    await expect(trigger(field(page, 'title'))).toHaveCount(1)
    await expect(comments).toHaveValue('تعليق محفوظ قبل إغلاق النافذة')
})
