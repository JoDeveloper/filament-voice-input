import { defineConfig } from '@playwright/test'
import { resolve } from 'node:path'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

// Give the real CC0 utterance a quiet tail, so the looping simulated microphone
// cannot repeat it before the review action. The numeric conflict UI test separately simulates a worker disagreement.
const wav = readFileSync('tests/Fixtures/audio/arabic_cc0_almais_16khz.wav')
const pcm = wav.indexOf('data') + 8
const audio = Buffer.concat([wav, Buffer.alloc(16000 * 2 * 6)])
audio.writeUInt32LE(audio.length - 8, 4)
audio.writeUInt32LE(audio.length - pcm, pcm - 4)
const file = resolve('.work/padded-cc0.wav')
mkdirSync('.work', { recursive: true })
writeFileSync(file, audio)
const port = Number(process.env.VOICE_DEMO_PORT ?? 8137)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid VOICE_DEMO_PORT')
const baseURL = process.env.DEMO_URL || `http://127.0.0.1:${port}`
export default defineConfig({
    testDir: 'tests/Browser',
    timeout: 45000,
    workers: 1,
    retries: 0,
    expect: { timeout: 12000 },
    reporter: 'list',
    use: {
        baseURL,
        viewport: { width: 1360, height: 950 },
        locale: 'ar-SA',
        screenshot: 'only-on-failure',
        launchOptions: {
            args: [
                '--use-fake-ui-for-media-stream',
                '--use-fake-device-for-media-stream',
                '--use-file-for-fake-audio-capture=' + file,
            ],
        },
    },
    webServer: process.env.DEMO_URL
        ? undefined
        : {
              command: `php artisan serve --host=127.0.0.1 --port=${port} --no-reload`,
              cwd: 'examples/demo',
              url: baseURL + '/voice-input',
              reuseExistingServer: !process.env.CI,
          },
})
