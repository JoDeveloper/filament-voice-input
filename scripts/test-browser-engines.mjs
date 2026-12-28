// Cross-engine checks use Web Audio with a public CC0 WAV. Only getUserMedia is
// substituted. Worklet resampling, the worker, the model and WASM are real.
import { webkit, firefox, chromium } from 'playwright'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const wav = (await readFile('tests/Fixtures/audio/arabic_cc0_almais_16khz.wav')).toString('base64')
const base = process.env.DEMO_URL || 'http://127.0.0.1:8137'
const browsers = { webkit, firefox, chromium }
assert.ok(process.argv.length > 2, 'Pass at least one browser name: chromium, webkit or firefox')
for (const name of process.argv.slice(2)) {
    const browser = await browsers[name].launch(
        name === 'firefox' && process.env.VOICE_FIREFOX_HOME
            ? { env: { ...process.env, CFFIXED_USER_HOME: process.env.VOICE_FIREFOX_HOME } }
            : {},
    )
    try {
        const page = await browser.newPage()
        const errors = []
        const external = []
        page.on('request', (request) => {
            const url = new URL(request.url())
            if (['http:', 'https:'].includes(url.protocol) && url.origin !== new URL(base).origin) {
                external.push(url.origin)
            }
        })
        page.setDefaultTimeout(15000)
        page.on('pageerror', (error) => errors.push(error.name))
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
                    document.querySelector('link[href*="/voice-input.css"]').outerHTML,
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
        await page.evaluate(() => {
            const host = document.querySelector('[data-voice-input]')
            if (!host) throw new Error('voice field host is missing')
            host.dataset.voiceInput = JSON.stringify({
                ...JSON.parse(host.dataset.voiceInput),
                reviewBeforeInsert: true,
            })
        })
        const start = page.locator('[data-voice-trigger]').first()
        // Check keyboard use on the isolated CSP page. The full demo exercises
        // pointer clicks and touch input separately in the Chromium suite.
        const activate = async (button) => {
            await button.waitFor({ state: 'visible' })
            if (name === 'chromium') await button.press('Enter')
            else await button.click()
        }
        await activate(start)
        const stop = page.locator('[data-voice-action=stop]')
        await stop.waitFor({ timeout: 9500 }).catch(async (e) => {
            console.error(
                name,
                await page.evaluate(() => ({
                    requested: window.fixtureRequested,
                    ready: window.fixtureReady,
                })),
                await page.locator('.fvi-inline,.fvi-toast').allInnerTexts(),
            )
            throw e
        })
        await page.waitForTimeout(2400)
        await activate(stop)
        const value = await page.locator('.fvi-inline .fvi-transcript').inputValue()
        assert.match(value, /الم[اي]+س/u)
        await activate(page.locator('[data-voice-action=insert]'))
        assert.ok((await page.locator('[id="form.title"]').inputValue()).includes(value))
        assert.deepEqual(errors, [], 'No uncaught page errors')
        assert.deepEqual(external, [], 'No external HTTP requests')
        console.log(name, browser.version(), 'passed')
    } catch (e) {
        console.error(name, e.message)
        process.exitCode = 1
    } finally {
        await browser.close()
    }
}
