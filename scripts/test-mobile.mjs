/**
 * Run real TinyASR mobile-browser checks against an already running demo.
 *
 * This intentionally uses Playwright's Pixel 7 and iPhone 13 device profiles.
 * It does not claim to replace testing on physical phones. The audio fixture is
 * the checked-in CC0 pronunciation and is played through Web Audio so that
 * WebKit and Chromium exercise the same getUserMedia boundary.
 *
 * Usage:
 *   DEMO_URL=http://127.0.0.1:8137 node scripts/test-mobile.mjs
 *
 * Start the demo separately when DEMO_URL is omitted:
 *   (cd examples/demo && php artisan serve --host=127.0.0.1 --port=8137)
 */

import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium, devices, webkit } from 'playwright'

const root = resolve(import.meta.dirname, '..')
const configuredUrl = process.env.DEMO_URL ?? 'http://127.0.0.1:8137'
const configured = new URL(configuredUrl)
if (configured.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(configured.hostname))
    throw new Error('Use the local demo on a loopback HTTP address.')
const basePath = configured.pathname.replace(/\/voice-input\/?$/, '').replace(/\/$/, '')
const baseUrl = `${configured.origin}${basePath}`
const route = `${baseUrl}/voice-input`
const mobileWork = resolve(root, '.work/mobile')
const fixtures = {
    arabic: resolve(root, 'tests/Fixtures/audio/arabic_cc0_almais_16khz.wav'),
    english: resolve(root, 'tests/Fixtures/audio/english_cc0_available_16khz.wav'),
}

const cases = [
    {
        name: 'Pixel 7 / Chromium / Arabic',
        browser: chromium,
        device: devices['Pixel 7'],
        language: 'ar-SD',
        fixture: 'arabic',
        fieldName: 'field_report',
        expected: /الم[اي]+س/u,
        original: 'نص الهاتف الأصلي',
        numberInput: 'رقم الحوالة صفر صفر اتنين تمانية',
        numberOutput: 'رقم الحوالة 0028',
    },
    {
        name: 'Pixel 7 / Chromium / English',
        browser: chromium,
        device: devices['Pixel 7'],
        language: 'en',
        fixture: 'english',
        fieldName: 'multilingual_notes',
        expected: /available/i,
        original: 'Original phone text',
    },
    {
        name: 'iPhone 13 / WebKit / Arabic',
        browser: webkit,
        device: devices['iPhone 13'],
        language: 'ar-Gulf',
        fixture: 'arabic',
        fieldName: 'field_report',
        expected: /الم[اي]+س/u,
        original: 'نص الهاتف الأصلي',
        numberInput: 'العدد ثلاثطاش ألف',
        numberOutput: 'العدد 13000',
    },
    {
        name: 'iPhone 13 / WebKit / English',
        browser: webkit,
        device: devices['iPhone 13'],
        language: 'en',
        fixture: 'english',
        fieldName: 'multilingual_notes',
        expected: /available/i,
        original: 'Original phone text',
    },
]

const action = (page, name) => page.locator(`[data-voice-action="${name}"]`)
const field = (page, name) => page.locator(`[id="form.${name}"]`).first()
const trigger = (target) =>
    target.locator('xpath=ancestor::*[@data-voice-input][1]').locator('[data-voice-trigger]')

function audioDataUrl(encoded) {
    return `data:audio/wav;base64,${encoded}`
}

async function installFixture(page, encoded) {
    await page.evaluate((audio) => {
        const media = navigator.mediaDevices
        if (!media || typeof MediaDevices === 'undefined' || !MediaDevices.prototype)
            throw new Error('mediaDevices is unavailable')
        Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
            configurable: true,
            value: async () => {
                const context = new AudioContext()
                const response = await fetch(audio)
                const bytes = await response.arrayBuffer()
                const source = context.createBufferSource()
                source.buffer = await context.decodeAudioData(bytes)
                const destination = context.createMediaStreamDestination()
                source.connect(destination)
                await context.resume()
                source.start(context.currentTime + 0.2)
                window.mobileFixtureRequested = true
                return destination.stream
            },
        })
    }, audioDataUrl(encoded))
}

async function assertMobileLayout(page, name) {
    const target = field(page, 'title')
    const mic = trigger(target)
    assert.equal(await page.locator('html').getAttribute('dir'), 'rtl', `${name} must be RTL`)
    assert.ok(await mic.isVisible(), `${name} microphone is visible`)
    const bounds = await mic.boundingBox()
    assert.ok(bounds && bounds.width >= 44 && bounds.height >= 44, `${name} touch target is at least 44px`)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    assert.equal(overflow, true, `${name} has no horizontal overflow`)
}

async function runCase(
    {
        name,
        browser: browserType,
        device,
        language,
        fixture,
        fieldName,
        expected,
        original,
        numberInput,
        numberOutput,
    },
    fixtureAudio,
) {
    const browser = await browserType.launch()
    const context = await browser.newContext({ ...device, locale: 'ar-SA', baseURL: baseUrl })
    const page = await context.newPage()
    const errors = []
    const external = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('request', (request) => {
        const url = new URL(request.url())
        if (/^https?:$/.test(url.protocol) && url.origin !== configured.origin) external.push(url.origin)
    })

    try {
        const response = await page.goto(route)
        assert.equal(response?.status(), 200, `${name} demo response`)
        await page.setViewportSize(device.viewport)
        await page.locator('[id="form.title"]').waitFor({ state: 'visible' })
        await installFixture(page, fixtureAudio)
        await assertMobileLayout(page, name)

        const target = field(page, fieldName)
        await target.waitFor({ state: 'visible' })
        const mic = trigger(target)
        await target.fill(original)
        await mic.tap()
        await page.locator('.fvi-inline select').selectOption(language)
        await action(page, 'startNow').tap()
        await action(page, 'stop').waitFor({ state: 'visible', timeout: 15000 })
        const recordingStarted = Date.now()
        await page.waitForFunction(
            () => document.querySelector('.fvi-time')?.textContent?.trim() === '00:01',
            null,
            { timeout: 15000 },
        )
        await page.waitForTimeout(Math.max(0, 1900 - (Date.now() - recordingStarted)))
        await action(page, 'stop').tap()

        const transcript = page.locator('.fvi-inline .fvi-transcript')
        await transcript.waitFor({ state: 'visible', timeout: 12000 })
        const recognized = await transcript.inputValue()
        assert.match(recognized, expected, `${name} returned the expected review`)
        let reviewed = recognized
        let numberConversion = false
        if (numberInput && numberOutput) {
            await transcript.fill(numberInput)
            await action(page, 'replaceNumber').tap()
            reviewed = await transcript.inputValue()
            assert.equal(reviewed, numberOutput)
            numberConversion = true
        } else {
            await transcript.fill('available voice input')
            reviewed = await transcript.inputValue()
        }
        assert.equal(await target.inputValue(), original)
        assert.ok(await page.locator('.fvi-inline').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
        await action(page, 'insert').tap()
        assert.ok((await target.inputValue()).includes(reviewed))
        await action(page, 'undo').tap()
        assert.equal(await target.inputValue(), original)
        assert.deepEqual(errors, [], `${name} page errors`)
        assert.deepEqual(external, [], `${name} external requests`)

        const result = {
            browser: name,
            engineVersion: browser.version(),
            viewport: device.viewport,
            deviceScaleFactor: device.deviceScaleFactor,
            rtl: (await page.locator('html').getAttribute('dir')) === 'rtl',
            touch: true,
            language,
            fixture,
            numberConversion,
            transcriptReviewed: true,
            insertionAndUndo: true,
            errors: errors.length,
            externalRequests: external.length,
        }
        console.log(JSON.stringify(result))
        return result
    } finally {
        await context.close()
        await browser.close()
    }
}

await mkdir(mobileWork, { recursive: true })
const audio = {
    arabic: (await readFile(fixtures.arabic)).toString('base64'),
    english: (await readFile(fixtures.english)).toString('base64'),
}
const results = []
for (const testCase of cases) results.push(await runCase(testCase, audio[testCase.fixture]))
await writeFile(resolve(mobileWork, 'latest.json'), JSON.stringify({ route, results }, null, 2) + '\n')
console.log(
    `Mobile emulation passed for ${results.length} device/language cases. Results: ${resolve(mobileWork, 'latest.json')}`,
)
