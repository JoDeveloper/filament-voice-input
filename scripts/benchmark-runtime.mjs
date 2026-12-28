// Local paired benchmark on the real demo. Run after installing the demo and its assets.
// Arguments are directories of built package assets. Only the supplied public WAV is played.
import { chromium } from 'playwright'
import { readFile, mkdtemp, writeFile, rm } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const base = new URL(process.env.DEMO_URL || 'http://127.0.0.1:8137')
assert(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname), 'Use a loopback demo')
const rounds = Number(process.env.ROUNDS ?? 5)
const assetDelay = Number(process.env.ASSET_DELAY_MS ?? 0)
assert(Number.isInteger(assetDelay) && assetDelay >= 0 && assetDelay <= 1000)
const modes = (process.env.MODES ?? 'lazy,preload').split(',')
const variants = process.argv.slice(2)
if (!variants.length) variants.push('dist')
assert(Number.isInteger(rounds) && rounds >= 1 && rounds <= 50)
assert(modes.every((mode) => ['preload', 'lazy'].includes(mode)))
const wav = await readFile('tests/Fixtures/audio/arabic_cc0_almais_16khz.wav')
// The simulated device starts playing at getUserMedia, before the worklet
// is connected. Give both builds the same 250 ms lead-in, like a user who
// waits for Listening. Keep the entire utterance and the exact-text gate.
const pcm = wav.indexOf('data') + 8
const leadInMs = 250
const audio = Buffer.concat([
    wav.subarray(0, pcm),
    Buffer.alloc(leadInMs * 32),
    wav.subarray(pcm),
    Buffer.alloc(16000 * 2 * 6),
])
audio.writeUInt32LE(audio.length - 8, 4)
audio.writeUInt32LE(audio.length - wav.indexOf('data') - 8, wav.indexOf('data') + 4)
const dir = await mkdtemp(join(tmpdir(), 'voice-bench-'))
const file = join(dir, 'mic.wav')
await writeFile(file, audio)
const browser = await chromium.launch({
    args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        '--use-file-for-fake-audio-capture=' + file,
    ],
})

async function run(build, mode) {
    const manifest = JSON.parse(await readFile(resolve(build, 'manifest.json'), 'utf8'))
    const page = await browser.newPage({ locale: 'ar-SA', viewport: { width: 1360, height: 950 } })
    const errors = []
    const downloads = []
    const binaries = []
    page.on('pageerror', (error) => errors.push(error.name))
    await page.route('**/*', async (route) => {
        const url = new URL(route.request().url())
        if (['http:', 'https:'].includes(url.protocol) && url.origin !== base.origin) {
            errors.push('external request')
            return route.abort()
        }
        if (url.pathname.endsWith('ar.tzf.gz')) downloads.push('model')
        if (url.pathname.endsWith('.wasm')) binaries.push(url.pathname.split('/').pop())
        if (
            assetDelay &&
            /\/(?:[^/]+\.gz|tinyasr(?:-relaxed)?\.wasm|tinyasr-worker\.js|capture-worklet\.js)$/.test(
                url.pathname,
            )
        )
            await new Promise((resolve) => setTimeout(resolve, assetDelay))
        if (url.pathname === '/voice-input' && route.request().isNavigationRequest()) {
            const response = await route.fetch()
            let body = await response.text()
            // Use the selected build's own SRI and versioned URLs, as its Blade view would.
            const config = body.match(
                /<script type="application\/json" data-voice-config>([\s\S]*?)<\/script>/,
            )
            assert(config, 'Missing demo configuration')
            const client = JSON.parse(config[1])
            const original = client.manifest
            const replacement = JSON.stringify({ ...client, manifest }).replaceAll('<', '\\u003c')
            body = body.replace(config[1], () => replacement)
            for (const key of ['js', 'css']) {
                const oldHash = original.assets[key].sha256
                const newHash = manifest.assets[key].sha256
                body = body
                    .replaceAll(
                        Buffer.from(oldHash, 'hex').toString('base64'),
                        Buffer.from(newHash, 'hex').toString('base64'),
                    )
                    .replaceAll(oldHash, newHash)
            }
            return route.fulfill({ response, body })
        }
        for (const { file } of Object.values(manifest.assets)) {
            if (url.pathname.endsWith('/' + file)) {
                assert(/^[A-Za-z0-9_.-]+$/.test(file))
                return route.fulfill({ path: resolve(build, file) })
            }
        }
        return route.continue()
    })
    await page.addInitScript(
        ({ mode }) => {
            const t = (window.voiceBench = { tracks: [], workers: 0 })
            const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
            navigator.mediaDevices.getUserMedia = async (...args) => {
                t.request = performance.now()
                const stream = await get(...args)
                t.tracks.push(...stream.getTracks())
                return stream
            }
            window.Worker = class extends Worker {
                constructor(...args) {
                    super(...args)
                    t.workers++
                    t.worker = performance.now()
                    this.addEventListener('message', ({ data }) => {
                        if (data.type === 'ready') t.workerReady = performance.now()
                    })
                }
            }
            document.addEventListener(
                'DOMContentLoaded',
                () => {
                    const field = document.getElementById('form.title')
                    field.addEventListener('voice-input:error', (e) => (t.error = e.detail.code))
                    const host = field.closest('[data-voice-input]')
                    host.dataset.voiceInput = JSON.stringify({
                        ...JSON.parse(host.dataset.voiceInput),
                        preload: mode === 'preload',
                        reviewBeforeInsert: true,
                    })
                    for (const key of ['model-ready', 'started', 'partial']) {
                        field.addEventListener('voice-input:' + key, (e) => {
                            if (key !== 'partial' || e.detail.length) t[key] ??= performance.now()
                        })
                    }
                    t.mounted = performance.now()
                },
                { once: true },
            )
        },
        { mode },
    )
    try {
        await page.goto(base.origin + '/voice-input')
        const field = page.locator('[id="form.title"]').first()
        await field.fill('')
        await page.waitForFunction(
            () => !!window.voiceBench.mounted && document.querySelector('[data-voice-trigger]'),
        )
        if (mode === 'preload') await page.waitForTimeout(1800)
        assert.equal(downloads.length, mode === 'preload' ? 1 : 0)
        await page.evaluate(() => {
            const t = window.voiceBench
            if (t.request) throw new Error('premature microphone request')
            const mic = document
                .getElementById('form.title')
                .closest('[data-voice-input]')
                .querySelector('[data-voice-trigger]')
            t.click = performance.now()
            mic.click()
        })
        await page.waitForFunction(() => window.voiceBench.started || window.voiceBench.error, null, {
            timeout: 15000,
        })
        assert.equal(await page.evaluate(() => window.voiceBench.error), undefined)
        const metrics = await page.evaluate(async () => {
            const t = window.voiceBench
            await new Promise((resolve) =>
                setTimeout(resolve, Math.max(0, t.started + 1850 - performance.now())),
            )
            const ready = new Promise((resolve) => {
                const observer = new MutationObserver(() => {
                    const result = document.querySelector('.fvi-transcript')
                    if (result?.value) {
                        observer.disconnect()
                        resolve({ text: result.value, at: performance.now() })
                    }
                })
                observer.observe(document.body, { subtree: true, childList: true })
                setTimeout(() => {
                    observer.disconnect()
                    resolve(null)
                }, 12000)
            })
            t.stop = performance.now()
            document.querySelector('[data-voice-action="stop"]').click()
            const review = await ready
            if (!review || !t.partial || !t.started || !t['model-ready'] || !t.workerReady || !t.request)
                throw new Error('missing milestone')
            return {
                modelReady: t['model-ready'] - t.click,
                listening: t.started - t.click,
                firstPartial: t.partial - t.click,
                stopToReview: review.at - t.stop,
                workerInit: t.workerReady - t.worker,
                mountToListening: t.started - t.mounted,
                text: review.text,
                workers: t.workers,
                ended: t.tracks.map((track) => track.readyState),
            }
        })
        assert.match(metrics.text.trim(), /^الميس[.]?$/u)
        assert.deepEqual(metrics.ended, ['ended'])
        assert.equal(metrics.workers, 1)
        assert.equal(downloads.length, 1)
        assert.equal(binaries.length, 1)
        assert.deepEqual(errors, [])
        delete metrics.text
        delete metrics.ended
        return { ...metrics, binary: binaries[0] }
    } finally {
        await page.close()
    }
}

const rows = []
try {
    for (let round = 0; round < rounds; round++) {
        for (const mode of modes) {
            for (const build of round % 2 ? [...variants].reverse() : variants) {
                const metrics = await run(build, mode)
                rows.push({ round, mode, build, ...metrics })
                console.error(
                    round,
                    mode,
                    build,
                    Math.round(metrics.listening),
                    Math.round(metrics.firstPartial),
                    Math.round(metrics.stopToReview),
                )
            }
        }
    }
    console.log(
        JSON.stringify(
            { browser: browser.version(), rounds, assetDelay, leadInMs, unit: 'ms', rows },
            null,
            2,
        ),
    )
    if (process.env.RUNTIME_CHECK === '1') {
        assert(rounds >= 5 && new Set(variants).size === 2 && variants.length === 2)
        assert(modes.includes('lazy') && modes.includes('preload'))
        const median = (mode, key, build) => {
            const values = rows
                .filter((row) => row.mode === mode && row.build === build)
                .map((row) => row[key])
                .sort((a, b) => a - b)
            const mid = Math.floor(values.length / 2)
            return (values[mid] + values[Math.floor((values.length - 1) / 2)]) / 2
        }
        const check = (mode, key, ratio) => {
            const [before, after] = variants.map((build) => median(mode, key, build))
            assert(after <= before * ratio, `${mode} ${key} exceeded budget: ${before} -> ${after}`)
        }
        check('preload', 'listening', 0.5)
        check('preload', 'firstPartial', 0.8)
        check('lazy', 'firstPartial', 1.15)
        if (rows.every((row) => row.build !== variants[1] || row.binary === 'tinyasr-relaxed.wasm'))
            check('lazy', 'stopToReview', 0.95)
    }
} finally {
    await browser.close()
    await rm(file)
    await rm(dir, { recursive: true })
}
