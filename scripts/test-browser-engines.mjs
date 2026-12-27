// Cross-engine checks use Web Audio with a public CC0 WAV. Only getUserMedia is
// substituted. Worklet resampling, the worker, the model and WASM are real.
import { webkit, firefox, chromium } from 'playwright'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const wav = (await readFile('tests/Fixtures/audio/arabic_cc0_almais_16khz.wav')).toString('base64')
const base = process.env.DEMO_URL || 'http://127.0.0.1:8137'
const browsers = { webkit, firefox, chromium }
for (const name of process.argv.slice(2)) {
    const browser = await browsers[name].launch()
    try {
        const page = await browser.newPage()
        page.setDefaultTimeout(15000)
        page.on('pageerror', (error) => console.error(name, error.message.slice(0, 160)))
        page.on('console', (message) => {
            if (message.type() === 'error') console.error(name, message.text().slice(0, 150))
        })
        const install = (encoded) => {
            Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
                configurable: true,
                value: async () => {
                    window.fixtureRequested = true
                    const context = new AudioContext()
                    const source = context.createBufferSource()
                    source.buffer = await context.decodeAudioData(
                        Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)).buffer,
                    )
                    const dest = context.createMediaStreamDestination()
                    source.connect(dest)
                    await context.resume()
                    source.start(context.currentTime + 0.35)
                    window.fixtureReady = true
                    return dest.stream
                },
            })
        }
        await page.goto(base + '/voice-input')
        // Exercise the package alone under an enforced script policy. The
        // Filament host still owns its own inline scripts and Alpine policy.
        if (name === 'chromium') {
            const minimal = await page.evaluate(() =>
                [
                    document.querySelector('script[data-voice-config]').outerHTML,
                    document.querySelector('script[src*="/voice-input.js"]').outerHTML,
                    document.querySelector('[data-voice-input]').outerHTML,
                ].join(''),
            )
            await page.route('**/csp-check', (route) =>
                route.fulfill({
                    contentType: 'text/html',
                    headers: {
                        'Content-Security-Policy':
                            "default-src 'self'; script-src 'self' blob: 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'",
                    },
                    body:
                        '<!doctype html><meta charset="UTF-8">' +
                        minimal.replace(/<button[^>]*data-voice-trigger[^>]*>[\s\S]*?<\/button>/g, ''),
                }),
            )
            await page.goto(base + '/csp-check')
        }
        await page.evaluate(install, wav)
        const start = page.locator('[data-voice-trigger]').first()
        await start.click()
        const stop = page.locator('[data-voice-action=stop]')
        await stop.waitFor({ timeout: 9500 }).catch(async (e) => {
            console.error(
                name,
                await page.evaluate(() => ({ requested: window.fixtureRequested, ready: window.fixtureReady })),
                await page.locator('dialog,.fvi-toast').allInnerTexts(),
            )
            throw e
        })
        await page.waitForTimeout(2400)
        await stop.click()
        const value = await page.locator('.fvi-transcript').inputValue()
        assert.match(value, /\p{Script=Arabic}/u)
        await page.locator('[data-voice-action=insert]').click()
        assert.ok((await page.locator('[id="form.title"]').inputValue()).includes(value))
        console.log(name, browser.version(), 'passed', value)
    } catch (e) {
        console.error(name, e.message)
        process.exitCode = 1
    } finally {
        await browser.close()
    }
}
