import { expect, test, type Page, type Locator } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { expectInlineRecording, inlineSurface, setReviewMode } from './inline'
const action = (page: Page, id: string) => page.locator('[data-voice-action="' + id + '"]')
const input = (page: Page, name: string) => page.locator('[id="form.' + name + '"]').first()
const trigger = (field: Locator) =>
    field.locator('xpath=ancestor::*[@data-voice-input][1]').locator('[data-voice-trigger]')
const review = (page: Page) => page.locator('.fvi-inline .fvi-transcript')
const metrics: Record<string, unknown> = {}
async function shot(page: Page, name: string) {
    if (!process.env.VOICE_SCREENSHOTS) return
    mkdirSync('docs/screenshots', { recursive: true })
    await page.screenshot({ path: 'docs/screenshots/' + name + '.png', animations: 'disabled' })
}
async function load(page: Page) {
    const response = await page.goto('/voice-input')
    expect(response?.status()).toBe(200)
    await expect(trigger(input(page, 'title'))).toBeVisible()
    await expect(input(page, 'title')).not.toHaveValue('')
}
async function record(page: Page, field: Locator, label?: string) {
    if (label)
        await field.evaluate((node) => {
            const times: Record<string, number> = { click: performance.now() }
            Object.assign(window, { voiceTimes: times })
            for (const name of ['model-ready', 'started', 'partial', 'completed'])
                node.addEventListener(
                    'voice-input:' + name,
                    (event) => {
                        if (name !== 'partial' || (event as CustomEvent).detail.length)
                            times[name] ??= performance.now()
                    },
                    { once: name !== 'partial' },
                )
        })
    const t = Date.now()
    await trigger(field).click()
    await expectInlineRecording(page)
    const ready = Date.now()
    await expect(page.locator('.fvi-partial')).toHaveText(/الم|الما|المي/)
    const partial = Date.now()
    if (label === 'first') await shot(page, 'recording')
    // Wait until the entire 1.262 s source has played through getUserMedia.
    await page.waitForTimeout(Math.max(0, 1850 - (Date.now() - ready)))
    const stop = Date.now()
    await action(page, 'stop').click()
    await expect(review(page)).toHaveValue(/\p{Script=Arabic}/u)
    if (label) {
        const times = await page.evaluate(() => window.voiceTimes)
        metrics[label] = {
            modelReadyMs: Math.round(times['model-ready'] - times.click),
            listeningMs: Math.round(times.started - times.click),
            firstPartialMs: Math.round(times.partial - times.started),
            stopToReviewMs: Date.now() - stop,
            clickToPartialVisibleMs: partial - t,
        }
    }
}

test('ordinary text inserts when Stop is pressed and keeps recording inline', async ({ page }) => {
    await load(page)
    const field = input(page, 'title')
    await field.fill('')
    await trigger(field).click()
    await expectInlineRecording(page)
    await expect(page.locator('.fvi-partial')).toHaveText(/الم|الما|المي/)
    await expect(field).toHaveValue('')
    await expect(page.locator('.fi-input-wrp .fvi-stop')).toBeVisible()
    await expect(page.locator('.fi-input-wrp + .fvi-inline .fvi-wave')).toBeVisible()
    await expect(page.locator('dialog[open]')).toHaveCount(0)
    await page.waitForTimeout(1850)
    await action(page, 'stop').click()
    await expect(field).toHaveValue(/الم[اي]+س/u)
    await expect(page.locator('.fvi-inline .fvi-transcript')).toHaveCount(0)
    await expect(page.locator('dialog[open]')).toHaveCount(0)
})

test('ordinary textarea keeps its value during capture and inserts inline on Stop', async ({ page }) => {
    await load(page)
    const field = input(page, 'description')
    await field.fill('مسودة محفوظة')
    await trigger(field).click()
    await expectInlineRecording(page)
    await expect(page.locator('.fvi-partial')).toHaveText(/الم|الما|المي/)
    await expect(field).toHaveValue('مسودة محفوظة')
    await field.evaluate(async (node) => {
        const id = node.closest('[wire\\:id]')!.getAttribute('wire:id')!
        await window.Livewire.find(id).$refresh()
    })
    const footer = page.locator('.fi-input-wrp > .fvi-inline')
    await expect(page.locator('.fvi-preview .fvi-partial')).toHaveText(/الم/)
    await expect(field).toHaveClass(/fvi-preview-source/)
    await expect(footer.locator('[data-voice-action="stop"]')).toHaveText('تم')
    await expect(footer.locator('.fvi-wave')).toBeVisible()
    const area = await field.boundingBox()
    const bar = await footer.boundingBox()
    expect(area!.width).toBeGreaterThanOrEqual(bar!.width - 1)
    expect(bar!.y).toBeGreaterThanOrEqual(area!.y + area!.height - 1)
    await page.waitForTimeout(1850)
    await action(page, 'stop').click()
    await expect(field).toHaveValue(/مسودة محفوظة.*الم[اي]+س/u)
    await expect(page.locator('.fvi-inline .fvi-transcript')).toHaveCount(0)
    await expect(page.locator('dialog[open]')).toHaveCount(0)
})

test('a narrow RTL field follows the draft and hands control back when typing', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 720 })
    await load(page)
    const field = input(page, 'title')
    const initial = 'زيارة المزرعة '.repeat(10)
    await field.fill(initial)
    await field.evaluate((node: HTMLInputElement) =>
        node.setSelectionRange(node.value.length, node.value.length),
    )
    await trigger(field).click()
    await expectInlineRecording(page)
    await expect(page.locator('.fvi-partial')).toHaveText(/الم/)
    const preview = page.locator('.fvi-preview')
    await expect(preview).toHaveText(/زيارة المزرعة.*الم/)
    const box = await preview.boundingBox()
    const caret = await preview.locator('.fvi-preview-caret').boundingBox()
    expect(caret!.x).toBeGreaterThanOrEqual(box!.x - 1)
    expect(caret!.x + caret!.width).toBeLessThanOrEqual(box!.x + box!.width + 1)
    await field.focus()
    await page.keyboard.insertText('يدوياً')
    await expect(field).toHaveValue(initial + 'يدوياً')
    await expect(preview).toHaveCount(0)
    await expect(inlineSurface(page)).toHaveCount(0)
    await expect(trigger(field)).toBeVisible()
})

test('real TinyASR, local requests only, tracks closed, undo, cached reload and offline review', async ({
    page,
    context,
    browser,
}) => {
    const requests: string[] = []
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (request) => {
        if (/^https?:/.test(request.url())) requests.push(request.method() + ' ' + request.url())
    })
    await page.addInitScript(() => {
        const devices = navigator.mediaDevices
        const original = devices.getUserMedia.bind(devices)
        const tracks: MediaStreamTrack[] = []
        Object.assign(window, { tracks })
        devices.getUserMedia = async (constraints) => {
            const stream = await original(constraints)
            tracks.push(...stream.getTracks())
            return stream
        }
    })
    await load(page)
    const field = input(page, 'title')
    const orig = await field.inputValue()
    expect(requests.filter((url) => url.includes('.tzf.gz'))).toHaveLength(0)
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await shot(page, 'form')
    await field.fill('')
    await setReviewMode(field)
    await record(page, field, 'first')
    const recognized = await review(page).inputValue()
    expect(recognized).toMatch(/الم[اي]+س/)
    await expect(field).toHaveValue('')
    await shot(page, 'review')
    expect(await page.evaluate(() => window.tracks.map((t) => t.readyState))).toEqual(['ended'])
    expect(requests.filter((url) => !url.startsWith('GET ' + locationOrigin(page) + '/'))).toEqual([])
    expect(requests.filter((url) => url.includes('.tzf.gz'))).toHaveLength(1)
    await action(page, 'insert').click()
    await expect(field).toHaveValue(recognized)
    await action(page, 'undo').click()
    await expect(field).toHaveValue('')
    await field.fill(orig)
    await page.reload()
    await expect(trigger(field)).toBeVisible()
    await expect(page.locator('[data-voice-diagnostic="offline"] dd')).toContainText('جاهز')
    if (process.env.VOICE_SCREENSHOTS) {
        await page
            .locator('.fi-voice-diagnostics')
            .screenshot({ path: 'docs/screenshots/diagnostics.png', animations: 'disabled' })
    }
    await context.setOffline(true)
    const before = requests.length
    await setReviewMode(field)
    await record(page, field, 'offline')
    expect(requests.slice(before)).toEqual([])
    await review(page).fill('مراجعة النص محليًا')
    await action(page, 'insert').click()
    await expect(review(page)).toHaveValue('مراجعة النص محليًا')
    await expect(field).toHaveValue(orig)
    await context.setOffline(false)
    await expect(field).toHaveValue(orig)
    await action(page, 'append').click()
    await expect(field).toHaveValue(orig + ' مراجعة النص محليًا')
    expect(errors).toEqual([])
    metrics.browser = browser.version()
    console.log('Local browser timings', metrics)
    if (process.env.VOICE_SCREENSHOTS)
        writeFileSync('docs/screenshots/timings.json', JSON.stringify(metrics, null, 2) + '\n')
})
const locationOrigin = (page: Page) => new URL(page.url()).origin

test('selection, append, editing, undo, cancel, pause and resume in a real Filament textarea', async ({
    page,
}) => {
    await load(page)
    const field = input(page, 'description')
    await field.fill('الزيارة غدًا')
    await field.evaluate((e: HTMLTextAreaElement) => {
        e.focus()
        e.setSelectionRange(8, e.value.length, 'backward')
    })
    await setReviewMode(field)
    await record(page, field)
    await review(page).fill('اليوم')
    await action(page, 'replaceSelection').click()
    await expect(field).toHaveValue('الزيارة اليوم')
    await action(page, 'undo').click()
    await expect(field).toHaveValue('الزيارة غدًا')
    await trigger(field).click()
    await action(page, 'pause').click()
    await action(page, 'resume').click()
    await action(page, 'cancel').click()
    await expect(field).toHaveValue('الزيارة غدًا')
    await record(page, field)
    await review(page).fill('للمراجعة')
    await action(page, 'append').click()
    await expect(field).toHaveValue('الزيارة غدًا للمراجعة')
    await page.getByText('حفظ تجريبي', { exact: true }).click()
    await expect(page.getByText('تم حفظ البيانات التجريبية', { exact: true })).toBeVisible()
    await expect(field).toHaveValue('الزيارة غدًا للمراجعة')
    await expect(trigger(field)).toHaveCount(1)
})

test('repeater, wizard and Filament action modal, with protected fields excluded', async ({ page }) => {
    await load(page)
    for (const name of ['read_only', 'sensitive']) await expect(trigger(input(page, name))).toHaveCount(0)
    const entries = page.locator('input[id^="form.items."]')
    await expect(entries).toHaveCount(2)
    await page.getByText('إضافة حقل', { exact: true }).click()
    await expect(entries).toHaveCount(3)
    await record(page, entries.last())
    await review(page).fill('عنصر صوتي')
    await action(page, 'insert').click()
    await expect(entries.last()).toHaveValue('عنصر صوتي')
    const summary = input(page, 'wizard.summary')
    await record(page, summary)
    await review(page).fill('ملخص الاجتماع')
    await action(page, 'insert').click()
    await page.getByText('توصية', { exact: true }).first().click()
    await expect(trigger(input(page, 'wizard.recommendation'))).toBeVisible()
    await page.getByText('ملخص', { exact: true }).first().click()
    await expect(summary).toHaveValue('ملخص الاجتماع')
    await page.getByText('حقل داخل نافذة منبثقة', { exact: true }).click()
    const modal = page.locator('textarea[id$=".modal_note"]')
    await record(page, modal)
    await review(page).fill('محتوى النافذة')
    await action(page, 'insert').click()
    await expect(modal).toHaveValue('محتوى النافذة')
})

test('offline first visit, failed download, cancellation, corruption and removal', async ({
    page,
    context,
}) => {
    await load(page)
    const field = input(page, 'title')
    await context.setOffline(true)
    await trigger(field).click()
    await expect(page.locator('.fvi-warning')).toContainText('أنت غير متصل')
    await context.setOffline(false)
    await page.route('**/ar.tzf.gz', (route) => route.fulfill({ status: 503 }))
    await page.locator('.fvi-inline [data-voice-action="retry"]').click()
    await expect(page.locator('.fvi-warning')).toContainText('تعذّر تنزيل')
    await action(page, 'cancel').click()
    await page.unroute('**/ar.tzf.gz')
    await action(page, 'download').click()
    const status = page.locator('[data-voice-diagnostic="offline"] dd')
    await expect(status).toContainText('جاهز')
    await page.evaluate(async () => {
        const name = (await caches.keys()).find((key) => key.startsWith('filament-voice-input-'))!
        const cache = await caches.open(name)
        const url = (await cache.keys()).find((r) => r.url.endsWith('ar.tzf.gz'))!
        await cache.put(url, new Response('broken'))
    })
    await action(page, 'verify').click()
    await expect(page.locator('[data-voice-diagnostic="model"] dd')).toContainText(/تالف|تعذّر|فشل/)
    await action(page, 'remove').click()
    await expect(page.locator('[data-voice-diagnostic="model"] dd')).toContainText('غير مثب')
})

test('dark mobile RTL layouts and keyboard shortcut', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await load(page)
    await page.locator('html').evaluate((node) => node.classList.add('dark'))
    await shot(page, 'mobile-dark')
    await input(page, 'multiline').focus()
    await page.keyboard.press('Alt+m')
    await expect(action(page, 'stop')).toBeVisible()
    await expect(inlineSurface(page)).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.keyboard.press('Escape')
    await expect(inlineSurface(page)).toHaveCount(0)
})

test('explicit search binding, interruption on removal, sensitive fields and cleanup', async ({ page }) => {
    await load(page)
    await page.evaluate(() => {
        const wrap = document.createElement('div')
        const input = document.createElement('input')
        input.type = 'search'
        input.id = 'search-example'
        wrap.append(input)
        document.body.prepend(wrap)
        if (!window.FilamentVoiceInput) throw new Error('Voice input extension API was not registered')
        window.detachSearch = window.FilamentVoiceInput.attach(input)
        input.addEventListener('input', () => input.setAttribute('data-search-value', input.value))
        const secret = document.createElement('input')
        secret.setAttribute('wire:model.live.debounce.500ms', 'payment.card_number')
        try {
            window.FilamentVoiceInput.attach(secret)
        } catch {
            return
        }
        throw new Error('Expected sensitive field rejection')
    })
    const field = page.locator('#search-example')
    const mic = page.locator('#search-example + [data-voice-trigger]')
    await mic.click()
    await expect(action(page, 'stop')).toBeVisible()
    await page
        .locator('[data-voice-trigger]')
        .last()
        .evaluate((button: HTMLButtonElement) => button.click())
    await expect(inlineSurface(page)).toHaveCount(1)
    await action(page, 'cancel').click()
    await mic.click()
    await expect(action(page, 'stop')).toBeVisible()
    await expect(page.locator('.fvi-partial')).toHaveText(/الم/)
    await page.waitForTimeout(1300)
    await action(page, 'stop').click()
    await expect(review(page)).toHaveValue(/الم/)
    await action(page, 'insert').click()
    await expect(field).toHaveAttribute('data-search-value', /الم/)
    await mic.click()
    await expect(action(page, 'stop')).toBeVisible()
    await field.evaluate((el) => el.remove())
    await expect(inlineSurface(page)).toHaveCount(0)
    await expect(page.locator('body > div:first-child [data-voice-trigger]')).toHaveCount(0)
    await page.evaluate(() => window.detachSearch())
})

test('three consecutive recordings reuse the same worker and model', async ({ page, context, browser }) => {
    const workers: string[] = []
    let downloads = 0
    page.on('worker', (worker) => workers.push(worker.url()))
    page.on('request', (r) => {
        if (r.url().endsWith('ar.tzf.gz')) downloads++
    })
    await load(page)
    const cdp = await context.newCDPSession(page)
    const heap = async () => (await cdp.send('Runtime.getHeapUsage')).usedSize
    const heapBytes = [await heap()]
    await page.evaluate(() => {
        let previous = performance.now()
        const frames: number[] = []
        const frame = (stamp: number) => {
            frames.push(stamp - previous)
            previous = stamp
            requestAnimationFrame(frame)
        }
        Object.assign(window, { voiceFrames: frames })
        requestAnimationFrame(frame)
    })
    const startWorkers = workers.length
    for (const name of ['title', 'description', 'comments']) {
        const control = input(page, name)
        if (name !== 'comments') await setReviewMode(control)
        await record(page, control, name)
        await action(page, 'cancel').click()
        heapBytes.push(await heap())
    }
    const frames = await page.evaluate(() =>
        window.voiceFrames.slice(1).sort((a: number, b: number) => a - b),
    )
    expect(frames.length).toBeGreaterThan(0)
    expect(downloads).toBe(1)
    expect(workers.length - startWorkers).toBe(1)
    const data = {
        browser: browser.version(),
        heapBytes,
        frames: frames.length,
        maxFrameGapMs: Math.round(frames[frames.length - 1]),
        p95FrameGapMs: Math.round(frames[Math.floor(0.95 * frames.length)]),
        recordings: [metrics.title, metrics.description, metrics.comments],
    }
    console.log('Repeat observations', data)
    if (process.env.VOICE_SCREENSHOTS)
        writeFileSync('docs/screenshots/repeated.json', JSON.stringify(data, null, 2) + '\n')
})

test('validation, repeater reorder and Livewire navigation keep the correct controls', async ({ page }) => {
    await load(page)
    const description = input(page, 'description')
    await description.fill('')
    await setReviewMode(description)
    await record(page, description)
    const recognized = await review(page).inputValue()
    await action(page, 'insert').click()
    await input(page, 'title').fill('')
    // Bypass the browser's required check to exercise the Laravel validation response.
    await page
        .locator('form[wire\\:submit=save]')
        .evaluate((form: HTMLFormElement) => (form.noValidate = true))
    await page.getByText('حفظ تجريبي', { exact: true }).click()
    await expect(
        page
            .locator('.fi-fo-field-wrp-error-message, .fi-fo-field-wrp-error, .fi-fo-field-error-message')
            .first(),
    ).toBeVisible()
    await expect(description).toHaveValue(recognized)
    await expect(trigger(description)).toHaveCount(1)
    const items = page.locator('input[id^="form.items."]')
    const first = await items.first().inputValue()
    await page.getByRole('button', { name: 'تحريك لأسفل', exact: true }).first().click()
    await expect(items.nth(1)).toHaveValue(first)
    await expect(trigger(items.nth(1))).toHaveCount(1)
    await trigger(items.nth(1)).click()
    await expect(action(page, 'stop')).toBeVisible()
    await page.evaluate(() => window.Livewire.navigate('/voice-input?from=integration'))
    await expect(page).toHaveURL(/from=integration/)
    await expect(inlineSurface(page)).toHaveCount(0)
    await expect(trigger(input(page, 'title'))).toHaveCount(1)
    await trigger(input(page, 'title')).click()
    await expect(action(page, 'stop')).toBeVisible()
    await action(page, 'cancel').click()
})
