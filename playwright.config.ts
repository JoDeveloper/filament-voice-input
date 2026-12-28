import { defineConfig } from '@playwright/test'
import { resolve } from 'node:path'

const port = Number(process.env.VOICE_PRO_PORT ?? 8141)
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid VOICE_PRO_PORT')
const baseURL = 'http://127.0.0.1:' + port
const wav = process.env.VOICE_PRO_WAV
export default defineConfig({
    testDir: 'tests/Browser',
    workers: 1,
    timeout: 45000,
    expect: { timeout: 6500 },
    use: {
        baseURL,
        screenshot: 'only-on-failure',
        launchOptions: {
            args: [
                '--use-fake-device-for-media-stream',
                '--use-fake-ui-for-media-stream',
                ...(wav ? ['--use-file-for-fake-audio-capture=' + resolve(wav)] : []),
            ],
        },
    },
    webServer: {
        command: 'php artisan serve --host=127.0.0.1 --port=' + port + ' --no-reload',
        cwd: 'examples/demo',
        url: baseURL + '/voice-to-form',
        reuseExistingServer: false,
        timeout: 20000,
    },
})
