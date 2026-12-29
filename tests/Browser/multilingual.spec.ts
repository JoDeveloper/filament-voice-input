import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { expectInlineRecording } from './inline'

const english = readFileSync('tests/Fixtures/audio/english_cc0_available_16khz.wav').toString('base64')
const arabic = readFileSync('tests/Fixtures/audio/arabic_cc0_almais_16khz.wav').toString('base64')
const field = (page: Page) => page.locator('[id="form.multilingual_notes"]')
const action = (page: Page, name: string) => page.locator('[data-voice-action="' + name + '"]')
const transcript = (page: Page) => page.locator('.fvi-inline .fvi-transcript')

// Feed one or both CC0 clips into one MediaStream, keeping the real worklet,
// worker and WASM recognition path active.
async function configureMicrophone(page: Page) {
    await page.evaluate(
        ({ englishAudio, arabicAudio }) => {
            const audioByLanguage = { en: englishAudio, ar: arabicAudio }
            window.nextVoiceLanguage = 'ar'
            window.tracks = []
            navigator.mediaDevices.getUserMedia = async () => {
                const context = new AudioContext()
                const language = window.nextVoiceLanguage
                const encoded = audioByLanguage[language === 'mixed' ? 'ar' : language]
                const data = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
                const buffer = await context.decodeAudioData(data.buffer)
                const source = context.createBufferSource()
                source.buffer = buffer
                const destination = context.createMediaStreamDestination()
                source.connect(destination)
                await context.resume()
                let last = source
                if (language === 'mixed') {
                    const second = context.createBufferSource()
                    const bytes = Uint8Array.from(atob(englishAudio), (c) => c.charCodeAt(0))
                    second.buffer = await context.decodeAudioData(bytes.buffer)
                    second.connect(destination)
                    // Trim the CC0 clips at their speech edges and schedule on
                    // one clock so decoding time cannot introduce a pause.
                    const start = context.currentTime + 0.2
                    const join = 1.015
                    source.start(start, 0, join)
                    second.start(start + join, 0.245)
                    last = second
                } else {
                    source.start(context.currentTime + 0.2)
                }
                last.onended = () => void context.close()
                window.tracks.push(...destination.stream.getTracks())
                return destination.stream
            }
        },
        { englishAudio: english, arabicAudio: arabic },
    )
}

async function record(page: Page, language: 'ar' | 'en' | 'mixed', activeLanguages = 'العربية + الإنجليزية') {
    await page.evaluate((nextLanguage) => {
        window.nextVoiceLanguage = nextLanguage
    }, language)
    await field(page)
        .locator('xpath=ancestor::*[@data-voice-input][1]')
        .locator('[data-voice-trigger]')
        .click()
    await expect(page.locator('.fvi-inline select')).toHaveCount(0)
    await expectInlineRecording(page)
    await expect(page.locator('.fvi-language')).toHaveText(activeLanguages)
    if (language === 'mixed') {
        await expect(page.locator('.fvi-partial')).toContainText(/الم[اي]+س.*available/iu)
        await expect(page.locator('.fvi-inline')).toHaveAttribute('data-state', 'listening')
        await expect(field(page)).toHaveValue('')
    } else await page.waitForTimeout(2000)
    await action(page, 'stop').click()
    const expected = {
        en: /available/i,
        ar: /الم[اي]+س/u,
        mixed: /الم[اي]+س.*available/iu,
    }
    await expect(transcript(page)).toHaveValue(expected[language])
    await expect(transcript(page)).toHaveAttribute('dir', 'auto')
    expect(await page.evaluate(() => window.tracks.every((track) => track.readyState === 'ended'))).toBe(true)
}

test('recognizes Arabic and English without switching and reuses both caches offline', async ({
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
    expect(models.sort()).toEqual(['ar.tzf.gz', 'en-ru-uk.tzf.gz'])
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
    await record(page, 'mixed')
    // Offline speech stays in the draft until the form can reconnect.
    await context.setOffline(false)
    await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(true)
    await action(page, 'insert').click()
    await expect(field(page)).toHaveValue(/الم[اي]+س.*available/iu)
    await action(page, 'undo').click()
    await expect(field(page)).toHaveValue('')
    await context.setOffline(true)
    await record(page, 'ar')
    await transcript(page).fill('رقم المعاملة صفر صفر اثنان ثمانية')
    await action(page, 'replaceNumber').click()
    await expect(transcript(page)).toHaveValue('رقم المعاملة 0028')
    await action(page, 'cancel').click()
    expect(models.sort()).toEqual(['ar.tzf.gz', 'en-ru-uk.tzf.gz'])
    expect(unexpected).toEqual([])
    expect(errors).toEqual([])
})

test('a missing English bundle falls back to Arabic and preserves its offline cache', async ({
    page,
    context,
}) => {
    await page.goto('/voice-input')
    await configureMicrophone(page)
    await page.route('**/en-ru-uk.tzf.gz', async (route) => {
        await route.fulfill({ status: 404 })
    })
    await record(page, 'ar', 'العربية')
    await action(page, 'cancel').click()
    await context.setOffline(true)
    await record(page, 'ar', 'العربية')
    await action(page, 'cancel').click()
    await expect(field(page)).toHaveValue('')
})

test('Voice to Form shows both languages before Stop and waits for review before applying', async ({
    page,
}) => {
    await page.goto('/voice-to-form?lang=ar')
    await configureMicrophone(page)
    await page.evaluate(() => {
        window.nextVoiceLanguage = 'mixed'
    })
    await page.locator('[data-voice-trigger]').click()
    await expectInlineRecording(page)
    const live = page.locator('.fvi-partial')
    await expect(live).toContainText(/الم[اي]+س.*available/iu, { timeout: 30000 })
    await expect(page.locator('.fvi-inline')).toHaveAttribute('data-state', 'listening')
    await expect(page.locator('[data-vtf-draft]')).toHaveValue('')
    for (const name of ['name', 'price', 'quantity', 'notes'])
        await expect(page.locator('[data-voice-form-target="' + name + '"]')).toHaveValue('')

    await page.locator('[data-voice-action="stop"]').click()
    await expect(page.locator('[data-vtf-draft]')).toHaveValue(/الم[اي]+س.*available/iu)
    await expect(page.locator('[data-vtf-review]')).toBeVisible()
    for (const name of ['name', 'price', 'quantity', 'notes'])
        await expect(page.locator('[data-voice-form-target="' + name + '"]')).toHaveValue('')
})
