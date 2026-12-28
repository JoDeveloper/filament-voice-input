import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { expectInlineRecording } from './inline'

const english = readFileSync('tests/Fixtures/audio/english_cc0_available_16khz.wav').toString('base64')
const field = (page: Page) => page.locator('[id="form.multilingual_notes"]')
const action = (page: Page, name: string) => page.locator('[data-voice-action="' + name + '"]')
const transcript = (page: Page) => page.locator('.fvi-inline .fvi-transcript')

// Keep the real microphone path for the Arabic fixture. Swap only the input
// stream for English, leaving the worklet, worker and WASM unchanged.
async function configureMicrophone(page: Page) {
    await page.evaluate((audio) => {
        const getMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
        window.tracks = []
        navigator.mediaDevices.getUserMedia = async (constraints) => {
            let stream: MediaStream
            if (document.querySelector('.fvi-language')?.textContent === 'الإنجليزية') {
                const context = new AudioContext()
                const source = context.createBufferSource()
                const data = Uint8Array.from(atob(audio), (c) => c.charCodeAt(0))
                source.buffer = await context.decodeAudioData(data.buffer)
                const destination = context.createMediaStreamDestination()
                source.connect(destination)
                await context.resume()
                source.start(context.currentTime + 0.2)
                source.onended = () => void context.close()
                stream = destination.stream
            } else {
                stream = await getMedia(constraints)
            }
            window.tracks.push(...stream.getTracks())
            return stream
        }
    }, english)
}

async function choose(page: Page, language: 'ar' | 'en' | 'ar-SD') {
    await field(page)
        .locator('xpath=ancestor::*[@data-voice-input][1]')
        .locator('[data-voice-trigger]')
        .click()
    const select = page.locator('.fvi-inline select')
    await expect(select.locator('option')).toHaveText([
        'العربية',
        'الإنجليزية',
        'العربية الخليجية',
        'العربية السودانية',
    ])
    await select.selectOption(language)
    await action(page, 'startNow').click()
}

async function record(page: Page, language: 'ar' | 'en' | 'ar-SD') {
    await choose(page, language)
    await expectInlineRecording(page)
    // Both recorded clips finish within 1.5 seconds, including the quiet lead-in.
    await page.waitForTimeout(2000)
    await action(page, 'stop').click()
    await expect(transcript(page)).toHaveValue(language === 'en' ? /^available[.!]*$/i : /الم[اي]+س/u)
    await expect(transcript(page)).toHaveAttribute('lang', language)
    await expect(transcript(page)).toHaveAttribute('dir', 'auto')
    expect(await page.evaluate(() => window.tracks.every((track) => track.readyState === 'ended'))).toBe(true)
}

test('switches real English and Arabic on one RTL form and reuses both caches offline', async ({
    page,
    context,
}) => {
    const models: string[] = []
    const unexpected: string[] = []
    const errors: Error[] = []
    page.on('pageerror', (error) => errors.push(error))
    await page.goto('/voice-input')
    const origin = new URL(page.url()).origin
    page.on('request', (request) => {
        const url = new URL(request.url())
        if (!url.protocol.startsWith('http')) return
        if (url.origin !== origin || request.method() !== 'GET') unexpected.push(request.url())
        if (url.pathname.endsWith('.tzf.gz')) models.push(url.pathname.split('/').pop()!)
    })
    await configureMicrophone(page)
    await record(page, 'en')
    expect(models).toEqual(['en-ru-uk.tzf.gz'])
    await transcript(page).fill('Please ship twelve boxes')
    await expect(page.locator('.fvi-inline')).toHaveAttribute('data-numeric-review', 'true')
    await expect(action(page, 'replaceNumber')).toHaveCount(0)
    await action(page, 'insert').click()
    await expect(field(page)).toHaveValue('Please ship twelve boxes')
    await action(page, 'undo').click()
    await expect(field(page)).toHaveValue('')

    await record(page, 'ar')
    await action(page, 'cancel').click()
    await page.reload()
    await expect(field(page)).toBeVisible()
    await configureMicrophone(page)
    await context.setOffline(true)
    await record(page, 'en')
    await action(page, 'insert').click()
    await expect(field(page)).toHaveValue('')
    await action(page, 'cancel').click()
    await record(page, 'ar-SD')
    await transcript(page).fill('رقم الحوالة صفر صفر اتنين تمانية')
    await action(page, 'replaceNumber').click()
    await expect(transcript(page)).toHaveValue('رقم الحوالة 0028')
    await action(page, 'cancel').click()
    expect(models).toEqual(['en-ru-uk.tzf.gz', 'ar.tzf.gz'])
    expect(unexpected).toEqual([])
    expect(errors).toEqual([])
})

test('a missing English bundle never opens the mic or invalidates cached Arabic', async ({
    page,
    context,
}) => {
    await page.goto('/voice-input')
    await configureMicrophone(page)
    await record(page, 'ar')
    await action(page, 'cancel').click()
    await page.route('**/en-ru-uk.tzf.gz', (route) => route.fulfill({ status: 404 }))
    await choose(page, 'en')
    await expect(page.locator('.fvi-warning')).toContainText('مفقود على الخادم')
    await expect(page.locator('.fvi-warning')).not.toContainText('en-ru-uk.tzf.gz')
    expect(await page.evaluate(() => window.tracks.length)).toBe(1)
    await action(page, 'cancel').click()
    await context.setOffline(true)
    await record(page, 'ar')
    await action(page, 'cancel').click()
    await expect(field(page)).toHaveValue('')
})
