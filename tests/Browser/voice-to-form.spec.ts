import { test, expect, type Page } from '@playwright/test'

const target = (page: Page, name: string) => page.locator('[data-voice-form-target="' + name + '"]')
const draft = '[data-vtf-draft]'
const apply = '[data-vtf-apply]'
const review = '[data-vtf-review]'
const boxes = '[data-vtf-results] input'

type LiveFormWindow = Window & {
    liveFormTest?: {
        partial: (text: string) => void
        finalText: string
    }
    liveFormEvents?: Record<string, number>
}

async function useLiveFormTestEngine(page: Page, reviewBeforeInsert = true): Promise<void> {
    await page.evaluate((review) => {
        const voice = window.FilamentVoiceInput
        const draftField = document.querySelector<HTMLTextAreaElement>('[data-vtf-draft]')
        const host = draftField?.closest<HTMLElement>('[data-voice-input]')
        if (!voice || !host) throw new Error('Voice form dictation is unavailable')

        const workletUrl = URL.createObjectURL(new Blob([`
            class TestVoiceProcessor extends AudioWorkletProcessor {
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
            registerProcessor('filament-voice-input', TestVoiceProcessor)
        `], { type: 'text/javascript' }))
        const state: NonNullable<LiveFormWindow['liveFormTest']> = (window as LiveFormWindow).liveFormTest = {
            partial: () => {},
            finalText: 'name Blue Rose price 25 quantity 4 notes voice note',
        }

        voice.engines.set('voice-form-browser-test', () => ({
            workletUrl,
            async initialize(options) {
                state.partial = options.onPartial
            },
            async loadModel() {},
            async start() {},
            async acceptAudio() {},
            async stop() {
                return { text: state.finalText }
            },
            async cancel() {},
            async dispose() {},
        }))
        const options = JSON.parse(host.dataset.voiceInput!)
        options.engine = 'voice-form-browser-test'
        options.languages = ['en']
        options.reviewBeforeInsert = review
        host.dataset.voiceInput = JSON.stringify(options)

        const counts: Record<string, number> = (window as LiveFormWindow).liveFormEvents = {}
        for (const type of ['input', 'change'])
            document.addEventListener(
                type,
                (event) => {
                    const element = event.target
                    if (!(element instanceof HTMLElement) || !element.matches('[data-voice-form-target]')) return
                    const key = element.dataset.voiceFormTarget + ':' + type
                    counts[key] = (counts[key] ?? 0) + 1
                },
                true,
            )
    }, reviewBeforeInsert)
    await expect(page.locator('[data-voice-trigger]')).toBeVisible()
}

async function sendLivePartial(page: Page, text: string): Promise<void> {
    await page.evaluate((value) => (window as LiveFormWindow).liveFormTest!.partial(value), text)
}

test('applies safe spoken form values when recording stops without saving the form', async ({ page }) => {
    const payloads: string[] = []
    page.on('request', (req) => {
        if (req.method() === 'POST') payloads.push(req.postData() ?? '')
    })
    await page.goto('/voice-to-form?lang=en')
    await useLiveFormTestEngine(page, false)

    await page.locator('[data-voice-trigger]').click()
    await expect(page.locator('[data-vtf-listening]')).toHaveAttribute('data-vtf-listening', '')
    await sendLivePartial(page, 'name Blue Rose price 24 quantity 4 notes temporary')
    await expect(target(page, 'price')).toHaveValue('24')
    await sendLivePartial(page, 'name Blue Rose price 25 quantity 4 notes voice note')
    await expect(target(page, 'price')).toHaveValue('25')

    await page.locator('[data-voice-action=stop]').click()
    await expect(page.locator('.fvi-inline')).toHaveCount(0)
    await expect(target(page, 'name')).toHaveValue('Blue Rose')
    await expect(target(page, 'price')).toHaveValue('25')
    await expect(target(page, 'quantity')).toHaveValue('4')
    await expect(target(page, 'notes')).toHaveValue('voice note')
    await expect(page.locator(boxes)).toHaveCount(0)
    await expect(page.locator(apply)).toBeHidden()
    await expect(page.locator(draft)).toHaveValue('')
    expect(await page.evaluate(() => (window as LiveFormWindow).liveFormEvents)).toEqual({
        'name:input': 1,
        'name:change': 1,
        'price:input': 1,
        'price:change': 1,
        'quantity:input': 1,
        'quantity:change': 1,
        'notes:input': 1,
        'notes:change': 1,
    })
    expect(payloads).toEqual([])

    await page.getByRole('button', { name: 'Save demo values' }).click()
    await expect(page.locator('[data-saved-field="name"]')).toHaveText('Blue Rose')
    expect(payloads.length).toBeGreaterThan(0)
})

for (const [locale, text, product] of [
    ['en', 'Blue Rose, twenty, three', 'Blue Rose'],
    ['ar', 'ورد، عشرين، ثلاثة', 'ورد'],
]) {
    test(`previews and applies a product without field labels in ${locale}`, async ({ page }) => {
        await page.goto('/voice-to-form?lang=' + locale)
        await useLiveFormTestEngine(page, false)
        await page.evaluate(value => { (window as LiveFormWindow).liveFormTest!.finalText = value }, text)
        await page.locator('[data-voice-trigger]').click()
        await expect(page.locator('[data-vtf-listening]')).toHaveAttribute('data-vtf-listening', '')
        await sendLivePartial(page, text)
        const checkProduct = async () => {
            await expect(target(page, 'name')).toHaveValue(product)
            await expect(target(page, 'price')).toHaveValue('20')
            await expect(target(page, 'quantity')).toHaveValue('3')
            await expect(target(page, 'notes')).toHaveValue('')
        }
        await checkProduct()
        await page.locator('[data-voice-action=stop]').click()
        await expect(page.locator('.fvi-inline')).toHaveCount(0)
        await checkProduct()
        await expect(page.locator(apply)).toBeHidden()
        await expect(page.locator(draft)).toHaveValue('')
        await expect(page.locator('[data-saved-field]')).toHaveCount(0)
    })
}

test('applies empty spoken fields and leaves replacements and manual edits for optional review', async ({ page }) => {
    await page.goto('/voice-to-form?lang=en')
    await target(page, 'name').fill('Keep')
    await target(page, 'name').blur()
    await useLiveFormTestEngine(page, false)

    await page.locator('[data-voice-trigger]').click()
    await expect(page.locator('[data-vtf-listening]')).toHaveAttribute('data-vtf-listening', '')
    await sendLivePartial(page, 'name Blue Rose price 25 quantity 4 notes voice note')
    await expect(target(page, 'price')).toHaveValue('25')
    await target(page, 'notes').fill('Manual note')
    await target(page, 'notes').blur()
    expect(await page.evaluate(() => (window as LiveFormWindow).liveFormEvents)).toEqual({
        'notes:input': 1,
        'notes:change': 1,
    })

    await page.locator('[data-voice-action=stop]').click()
    await expect(page.locator('.fvi-inline')).toHaveCount(0)
    await expect(target(page, 'name')).toHaveValue('Keep')
    await expect(target(page, 'price')).toHaveValue('25')
    await expect(target(page, 'quantity')).toHaveValue('4')
    await expect(target(page, 'notes')).toHaveValue('Manual note')
    await expect(page.locator(boxes)).toHaveCount(2)
    await expect(page.locator(boxes).nth(0)).not.toBeChecked()
    await expect(page.locator(boxes).nth(1)).not.toBeChecked()
    expect(await page.evaluate(() => (window as LiveFormWindow).liveFormEvents)).toEqual({
        'notes:input': 1,
        'notes:change': 1,
        'price:input': 1,
        'price:change': 1,
        'quantity:input': 1,
        'quantity:change': 1,
    })
})

for (const lang of ['en', 'ar']) {
    test('review, confirm and manually submit the ' + lang + ' product form', async ({ page }) => {
        const errors: string[] = []
        page.on('pageerror', (error) => errors.push(error.message))
        const arabic = lang === 'ar'
        await page.setViewportSize(arabic ? { width: 390, height: 844 } : { width: 1220, height: 940 })
        await page.goto('/voice-to-form?lang=' + lang)
        await expect(page.locator('fvi-voice-to-form')).toHaveAttribute('dir', arabic ? 'rtl' : 'ltr')
        await expect(page.locator('[data-voice-trigger]')).toBeVisible()
        const payloads: string[] = []
        page.on('request', (req) => {
            if (req.method() === 'POST') payloads.push(req.postData() ?? '')
        })
        const text = await page.locator('[data-voice-to-form-example]').innerText()
        await page.locator(draft).fill(text)
        await page.locator(review).click()
        await expect(page.locator(boxes)).toHaveCount(4)
        await expect(target(page, 'name')).toHaveValue('')
        await expect(target(page, 'price')).toHaveValue('')
        await expect(target(page, 'quantity')).toHaveValue('')
        expect(payloads).toEqual([])
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
        if (process.env.VOICE_FORM_SCREENSHOTS)
            await page.screenshot({ path: '.work/' + lang + '.png', fullPage: true })
        await page.locator(apply).click()
        const expected = {
            name: arabic ? 'Blue Rose' : 'iPhone 15 Pro',
            price: arabic ? '20' : '3500',
            quantity: arabic ? '3' : '1',
            notes: 'هاتف جديد',
        }
        for (const [key, value] of Object.entries(expected))
            await expect(target(page, key)).toHaveValue(value)
        await expect(page.locator(draft)).toHaveValue('')
        await expect(page.locator('[data-voice-to-form-saved]')).toHaveCount(0)
        expect(payloads).toEqual([])
        await page.locator('form[wire\\:submit="save"] button[type=submit]').click()
        for (const [key, value] of Object.entries(expected))
            await expect(page.locator('[data-saved-field="' + key + '"]')).toHaveText(value)
        expect(payloads.length).toBeGreaterThan(0)
        expect(payloads.join('')).not.toContain(text)
        expect(errors).toEqual([])
    })
}

test('reviews and applies separated numbers from an edited mixed-language draft', async ({ page }) => {
    await page.goto('/voice-to-form?lang=en')
    await page.locator(draft).fill('product name Blue Rose السعر 203 quantity three')
    await page.locator(review).click()
    await expect(page.locator('[data-vtf-results] label')).toHaveCount(3)
    await page.locator(draft).fill('product name Blue Rose السعر عشرون quantity three')
    await page.locator(review).click()

    const rows = page.locator('[data-vtf-results] label')
    await expect(rows).toHaveCount(3)
    await expect(rows.nth(0)).toContainText('Blue Rose')
    await expect(rows.nth(1)).toContainText('20')
    await expect(rows.nth(2)).toContainText('3')
    await page.locator(apply).click()
    await expect(target(page, 'name')).toHaveValue('Blue Rose')
    await expect(target(page, 'price')).toHaveValue('20')
    await expect(target(page, 'quantity')).toHaveValue('3')
})

test('reject stale previews and require explicit opt-in to replace existing values', async ({ page }) => {
    await page.goto('/voice-to-form')
    await target(page, 'name').fill('Keep')
    await page.locator(draft).fill('name Rose price 12.50 quantity 8')
    await page.locator(review).click()
    await expect(page.locator(boxes).first()).not.toBeChecked()
    await target(page, 'quantity').fill('9')
    await page.locator(apply).click()
    await expect(page.locator('[data-vtf-status]')).toContainText('form changed')
    await expect(target(page, 'price')).toHaveValue('')
    await page.locator(review).click()
    await page.locator(boxes).last().check()
    await page.locator(apply).click()
    await expect(target(page, 'quantity')).toHaveValue('8')
    await expect(target(page, 'name')).toHaveValue('Keep')
    await expect(target(page, 'price')).toHaveValue('12.50')
})

test('honors explicit transcript review while protecting edits and previews', async ({ page }) => {
    const payloads: string[] = []
    page.on('request', (req) => {
        if (req.method() === 'POST') payloads.push(req.postData() ?? '')
    })
    await page.goto('/voice-to-form?lang=en')
    await useLiveFormTestEngine(page)
    await target(page, 'price').evaluate((field) => {
        const input = field as HTMLInputElement
        input.name = 'demo_price'
    })

    await page.locator('[data-voice-trigger]').click()
    await expect(page.locator('[data-vtf-listening]')).toHaveAttribute('data-vtf-listening', '')
    await sendLivePartial(page, 'name Blue Rose price 25 quantity 4 notes temporary')
    await expect(target(page, 'name')).toHaveValue('Blue Rose')
    await expect(target(page, 'price')).toHaveValue('25')
    await expect(target(page, 'quantity')).toHaveValue('4')
    await expect(target(page, 'notes')).toHaveValue('temporary')
    await expect(target(page, 'name')).toHaveAttribute('data-vtf-preview', '')

    await sendLivePartial(page, 'name Blue Rose price 25')
    await expect(target(page, 'quantity')).toHaveValue('')
    await expect(target(page, 'quantity')).not.toHaveAttribute('data-vtf-preview', '')
    await sendLivePartial(page, 'name Blue Rose price 25 quantity 4 notes voice note')
    await expect(target(page, 'quantity')).toHaveValue('4')

    const pendingFormData = await page.locator('form[wire\\:submit="save"]').evaluate((form) =>
        new FormData(form as HTMLFormElement).get('demo_price'),
    )
    expect(pendingFormData).toBe('')
    await page.getByRole('button', { name: 'Save demo values' }).click()
    expect(payloads).toEqual([])
    expect(await page.evaluate(() => (window as LiveFormWindow).liveFormEvents)).toEqual({})

    await page.locator('[data-voice-action=cancel]').click()
    await expect(target(page, 'name')).toHaveValue('')
    await expect(target(page, 'price')).toHaveValue('')
    await expect(target(page, 'quantity')).toHaveValue('')
    await expect(target(page, 'notes')).toHaveValue('')

    await page.locator('[data-voice-trigger]').click()
    await expect(page.locator('[data-vtf-listening]')).toHaveAttribute('data-vtf-listening', '')
    await sendLivePartial(page, 'name Blue Rose price 25 quantity 4 notes voice note')
    await sendLivePartial(page, 'name Blue Rose السعر 26 quantity 4 notes voice note')
    await expect(target(page, 'price')).toHaveValue('26')
    await target(page, 'notes').fill('Manual note')
    await expect(target(page, 'notes')).not.toHaveAttribute('data-vtf-preview', '')
    await sendLivePartial(page, 'name Blue Rose price 25 quantity 4 notes changed by voice')
    await expect(target(page, 'notes')).toHaveValue('Manual note')

    await page.locator('[data-voice-action=stop]').click()
    await expect(page.locator('.fvi-transcript')).toHaveValue('name Blue Rose price 25 quantity 4 notes voice note')
    await page.locator('[data-voice-action=insert]').click()
    await expect(page.locator(boxes)).toHaveCount(4)
    await expect(target(page, 'name')).toHaveValue('Blue Rose')
    await expect(target(page, 'price')).toHaveValue('25')
    await expect(target(page, 'quantity')).toHaveValue('4')
    await expect(target(page, 'notes')).toHaveValue('Manual note')
    await expect(page.locator(boxes).nth(3)).not.toBeChecked()
    await page.locator(boxes).nth(0).uncheck()
    await expect(target(page, 'name')).toHaveValue('')
    await expect(target(page, 'name')).not.toHaveAttribute('data-vtf-preview', '')
    await page.locator(boxes).nth(0).check()
    await expect(target(page, 'name')).toHaveValue('Blue Rose')
    expect(payloads).toEqual([])

    await page.locator(apply).click()
    await expect(target(page, 'name')).toHaveValue('Blue Rose')
    await expect(target(page, 'price')).toHaveValue('25')
    await expect(target(page, 'quantity')).toHaveValue('4')
    await expect(target(page, 'notes')).toHaveValue('Manual note')
    await expect(page.locator(draft)).toHaveValue('')
    const events = await page.evaluate(() => (window as LiveFormWindow).liveFormEvents)
    expect(events).toEqual({
        'name:input': 1,
        'name:change': 1,
        'price:input': 1,
        'price:change': 1,
        'quantity:input': 1,
        'quantity:change': 1,
        'notes:input': 1,
        'notes:change': 1,
    })
    expect(payloads).toEqual([])

    await page.getByRole('button', { name: 'Save demo values' }).click()
    await expect(page.locator('[data-saved-field="name"]')).toHaveText('Blue Rose')
    await expect(page.locator('[data-saved-field="notes"]')).toHaveText('Manual note')
    expect(payloads.length).toBeGreaterThan(0)
    expect(payloads.join('')).toContain('Blue Rose')
})

test('show issues, support editing and discard, and never interpret markup', async ({ page }) => {
    await page.goto('/voice-to-form')
    await page
        .locator(draft)
        .fill('price ten price five quantity minus three notes okay <img src=x onerror=alert()> end')
    await page.locator(review).click()
    await expect(page.locator('[data-vtf-results]')).toContainText('only once')
    await expect(page.locator('[data-vtf-results]')).toContainText('Check the number')
    await expect(page.locator('[data-vtf-results] img')).toHaveCount(0)
    await page.locator(draft).fill('no matches')
    await expect(page.locator(apply)).toBeHidden()
    await page.locator(review).click()
    await expect(page.locator('[data-vtf-status]')).toContainText('No fields matched')
    await page.locator('[data-vtf-clear]').click()
    await expect(page.locator(draft)).toHaveValue('')
    await expect(target(page, 'notes')).toHaveValue('')
})

test('the sample button only opens review and stays in scope after a Livewire render', async ({ page }) => {
    await page.goto('/voice-to-form')
    await page.locator('.demo-example button').click()
    await expect(page.locator(boxes)).toHaveCount(4)
    await expect(target(page, 'price')).toHaveValue('')
    await page.locator(apply).click()
    await page.getByRole('button', { name: 'Save demo values' }).click()
    await expect(page.locator('[data-voice-to-form-saved]')).toBeVisible()
    await page.locator(draft).fill('quantity five')
    await page.locator(review).click()
    await page.locator(boxes).check()
    await page.locator(apply).click()
    await expect(target(page, 'quantity')).toHaveValue('5')
    await expect(page.locator('[data-saved-field="quantity"]')).toHaveText('1')
})

test('starts Arabic and English together and never applies an offline draft automatically', async ({
    page,
    context,
}) => {
    await page.goto('/voice-to-form')
    await page.locator('[data-voice-trigger]').click()
    await expect(page.locator('.fvi-inline select')).toHaveCount(0)
    await expect(page.locator('.fvi-inline .fvi-language')).toHaveText(/Arabic.*\+.*English/i, {
        timeout: 30000,
    })
    await page.locator('[data-voice-action=cancel]').click()
    await context.setOffline(true)
    await page.locator(draft).fill('name Pen quantity 2')
    await page.locator(review).click()
    await page.locator(apply).click()
    await expect(page.locator('[data-vtf-status]')).toHaveText(/Reconnect/)
    await context.setOffline(false)
    await expect(target(page, 'quantity')).toHaveValue('')
    await page.locator(apply).click()
    await expect(target(page, 'quantity')).toHaveValue('2')
})
