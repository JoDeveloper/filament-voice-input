import { expect, test, type Locator, type Page } from '@playwright/test'

const trigger = (field: Locator) => field.locator('xpath=following-sibling::*[1][@data-voice-trigger]')
const action = (page: Page, name: string) => page.locator(`[data-voice-action="${name}"]`)

type ExtensionState = {
    processor: number
    field: number
    strategy: number
    initialize: number
    loadModel: number
    start: number
    error: string
}

type ExtensionWindow = Window & {
    extensionDetach?: () => void
    extensionFailDetach?: () => void
    extensionState?: ExtensionState
}

async function load(page: Page): Promise<void> {
    const response = await page.goto('/voice-input')
    expect(response?.status()).toBe(200)
    await expect(page.locator('[data-voice-trigger]').first()).toBeVisible()
}

async function registerExtensions(page: Page): Promise<void> {
    await page.evaluate(() => {
        const voice = window.FilamentVoiceInput
        if (!voice) throw new Error('FilamentVoiceInput is unavailable')

        const state: ExtensionState = {
            processor: 0,
            field: 0,
            strategy: 0,
            initialize: 0,
            loadModel: 0,
            start: 0,
            error: '',
        }
        const workletSource = `
            class ExtensionVoiceProcessor extends AudioWorkletProcessor {
                constructor() {
                    super()
                    this.port.onmessage = (event) => {
                        if (event.data?.type === 'stop') this.port.postMessage({ type: 'stopped' })
                        if (event.data?.type === 'cancel') this.port.postMessage({ type: 'cancelled' })
                    }
                }
                process(_inputs, outputs) {
                    for (const output of outputs) for (const channel of output) channel.fill(0)
                    return true
                }
            }
            registerProcessor('filament-voice-input', ExtensionVoiceProcessor)
        `
        const workletUrl = URL.createObjectURL(new Blob([workletSource], { type: 'text/javascript' }))
        const customField = (element: HTMLElement) => {
            const node = element as HTMLTextAreaElement
            if (!(node instanceof HTMLTextAreaElement)) return null
            return {
                element,
                get value() {
                    return node.value
                },
                hasSelection: false,
                valid: () => node.isConnected && !node.disabled,
                insert(text: string) {
                    state.field++
                    const old = node.value
                    const next = old ? old + ' | ' + text : text
                    node.value = next
                    node.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
                    return () => {
                        if (node.value !== next) return
                        node.value = old
                        node.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
                    }
                },
            }
        }

        voice.fields.set('browser-field', customField)
        voice.processors.add((text) => {
            state.processor++
            return text + ' مخصص'
        })
        voice.strategies.set('cursor', (field, text, mode) => {
            state.strategy++
            return field.insert(text + ' استراتيجية', mode)
        })
        voice.errors.add((code, field) => {
            state.error = code
            field.dataset.extensionError = code
        })

        voice.engines.set('browser-extension', () => ({
            workletUrl,
            async initialize() {
                state.initialize++
            },
            async loadModel() {
                state.loadModel++
            },
            async start() {
                state.start++
            },
            async acceptAudio() {},
            async stop() {
                return { text: 'تجربة' }
            },
            async cancel() {},
            async dispose() {},
        }))
        voice.engines.set('browser-extension-error', () => ({
            workletUrl,
            async initialize() {
                throw new DOMException('simulated microphone busy', 'NotReadableError')
            },
            async loadModel() {},
            async start() {},
            async acceptAudio() {},
            async stop() {
                return { text: '' }
            },
            async cancel() {},
            async dispose() {},
        }))

        const success = document.createElement('textarea')
        success.id = 'extension-success'
        document.body.append(success)
        const failure = document.createElement('textarea')
        failure.id = 'extension-failure'
        document.body.append(failure)
        const extensionWindow = window as ExtensionWindow
        extensionWindow.extensionState = state
        extensionWindow.extensionDetach = voice.attach(success, {
            adapter: 'browser-field',
            engine: 'browser-extension',
            offline: false,
            reviewBeforeInsert: false,
            confirmBeforeReplace: false,
            autoPunctuation: false,
            arabicNormalization: false,
            autoStopSilence: 0,
            maxDuration: 10,
        })
        extensionWindow.extensionFailDetach = voice.attach(failure, {
            adapter: 'browser-field',
            engine: 'browser-extension-error',
            offline: false,
            reviewBeforeInsert: true,
            confirmBeforeReplace: false,
            autoPunctuation: false,
            arabicNormalization: false,
            autoStopSilence: 0,
            maxDuration: 10,
        })
    })
}

test('runs registered field, processor, strategy and engine, then detaches cleanly', async ({ page }) => {
    await load(page)
    await registerExtensions(page)

    const field = page.locator('#extension-success')
    await expect(trigger(field)).toBeVisible()
    await trigger(field).click()
    await expect(action(page, 'stop')).toBeVisible()
    await action(page, 'stop').click()
    await expect(field).toHaveValue('تجربة مخصص استراتيجية')
    await expect
        .poll(() =>
            page.evaluate(() => (window as ExtensionWindow).extensionState),
        )
        .toMatchObject({ processor: 1, field: 1, strategy: 1, initialize: 1, loadModel: 1, start: 1 })

    await page.evaluate(() => (window as ExtensionWindow).extensionDetach?.())
    await expect(trigger(field)).toHaveCount(0)
})

test('routes custom engine failures through the translated error extension', async ({ page }) => {
    await load(page)
    await registerExtensions(page)

    const field = page.locator('#extension-failure')
    await expect(trigger(field)).toBeVisible()
    await trigger(field).click()
    await expect(page.locator('.fvi-warning')).toContainText('الميكروفون')
    await expect(field).toHaveAttribute('data-extension-error', 'busy')
    await expect
        .poll(() => page.evaluate(() => (window as ExtensionWindow).extensionState?.error))
        .toBe('busy')
    await action(page, 'cancel').click()
    await page.evaluate(() => (window as ExtensionWindow).extensionFailDetach?.())
    await expect(trigger(field)).toHaveCount(0)
})
