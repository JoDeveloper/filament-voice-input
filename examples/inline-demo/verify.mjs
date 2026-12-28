import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'

const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:8191').origin
const evidence = '.work/filament-listing'
mkdirSync(evidence, { recursive: true })
for (const [locale, clip, pattern, width] of [
    ['en', 'english_cc0_available', /available/i, 1280],
    ['ar', 'arabic_cc0_almais', /الم[اي]+س/u, 390],
]) {
    const browser = await chromium.launch({
        args: [
            '--use-fake-device-for-media-stream',
            '--use-fake-ui-for-media-stream',
            '--use-file-for-fake-audio-capture=' + resolve('tests/Fixtures/audio/' + clip + '_16khz.wav'),
        ],
    })
    try {
        const page = await browser.newPage({ viewport: { width, height: 920 } })
        const issues = []
        page.on('pageerror', (err) => issues.push(err.message))
        page.on('console', (msg) => {
            if (msg.type() === 'error') issues.push(msg.text())
        })
        page.on('request', (req) => {
            const url = new URL(req.url())
            if (url.origin !== origin || !['GET', 'HEAD'].includes(req.method())) {
                issues.push(req.method() + ' ' + url.pathname)
            }
        })
        page.on('response', (res) => {
            if (res.status() >= 400) issues.push(res.status() + ' ' + res.url())
        })
        const snap = (state) =>
            page.screenshot({ path: evidence + '/' + locale + '-' + state + '.png', fullPage: true })
        try {
            await page.goto(origin + (locale === 'ar' ? '/ar/' : '/'))
            await page.waitForSelector('[data-voice-trigger]', { timeout: 6000 })
            await snap('ready')
            for (const id of ['title', 'notes']) {
                const field = page.locator('#' + id)
                const trigger = page.locator('.field').filter({ has: field }).locator('[data-voice-trigger]')
                await trigger.click()
                await page
                    .locator('.fvi-inline[data-state="listening"],.fvi-warning:not(:empty)')
                    .first()
                    .waitFor({ timeout: 75000 })
                assert.equal(await page.locator('.fvi-warning').textContent(), '')
                assert.equal(await page.locator('#language').isDisabled(), true)
                const recordingStarted = Date.now()
                await page.waitForFunction(
                    () => document.querySelector('.fvi-time')?.textContent?.trim() === '00:01',
                    null,
                    { timeout: 9000 },
                )
                await snap(id)
                assert.equal(await field.inputValue(), '')
                assert.equal(await page.locator('dialog[open]').count(), 0)
                await page.waitForTimeout(Math.max(0, 1850 - (Date.now() - recordingStarted)))
                await page.locator('[data-voice-action="stop"]').click()
                await page.locator('.fvi-inline').waitFor({ state: 'detached', timeout: 9000 })
                const inserted = await field.inputValue()
                console.log(locale, id, inserted)
                assert.match(inserted, pattern)
                await page.locator('[data-voice-action="undo"]').click()
                assert.equal(await field.inputValue(), '')
            }
            await page.locator('summary').click()
            const duration = await page.evaluate(async () => {
                const video = document.querySelector('video')
                video.muted = true
                await video.play()
                video.pause()
                return video.duration
            })
            assert.ok(duration > 10 && duration < 20)
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
            assert.deepEqual(issues, [])
            console.log(locale, 'playback OK', duration, 's, first-party reads only')
        } catch (error) {
            await snap('error')
            console.error(
                issues.slice(0, 6),
                await page.locator('.fvi-warning,.fvi-notice,.fvi-toast').allTextContents(),
            )
            throw error
        }
    } finally {
        await browser.close()
    }
}
