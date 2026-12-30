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
        ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
            ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
            : {}),
        args: [
            '--use-fake-device-for-media-stream',
            '--use-fake-ui-for-media-stream',
            '--use-file-for-fake-audio-capture=' + resolve('tests/Fixtures/audio/' + clip + '_16khz.wav'),
        ],
    })
    try {
        const page = await browser.newPage({ viewport: { width, height: 920 } })
        // Check which field names reach the recognizer on each recording.
        await page.addInitScript(() => {
            window.recognitionStarts = []
            const post = Worker.prototype.postMessage
            Worker.prototype.postMessage = function (message, ...args) {
                if (message.type === 'start') {
                    window.recognitionStarts.push({
                        language: message.language,
                        hints: message.arabicFieldHints ?? [],
                    })
                }
                return post.call(this, message, ...args)
            }
        })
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
            assert.equal(await page.locator('#voice-to-form').isVisible(), true)
            assert.equal(await page.locator('#dictation').isVisible(), false)
            assert.equal(await page.locator('#dictation-language-control').isVisible(), false)
            const formOptions = JSON.parse(
                await page.locator('#voice-to-form [data-voice-input]').getAttribute('data-voice-input'),
            )
            assert.equal(formOptions.language, locale, 'form preview follows the selected locale')
            assert.deepEqual(formOptions.languages.slice().sort(), ['ar', 'en'], 'form recognizes both languages')
            assert.match(
                await page.locator('#voice-to-form fvi-voice-to-form .vtf-intro').textContent(),
                /empty fields fill as you speak|الحقول الفارغة المطابقة أثناء كلامك/u,
                'Voice to Form explains live field filling in both locales',
            )
            await snap('ready')

            // Exercise the bundled examples, review, draft edits and all four targets.
            await page.locator('#reset-product').click()
            await page.locator('#load-example').click()
            const draft = page.locator('#voice-to-form [data-vtf-draft]')
            const examples = {
                en: 'أضف منتج iPhone 15 Pro بسعر ٣٥٠٠ والكمية ١ وملاحظات هاتف جديد',
                ar: 'المنتج اسمه Blue Rose السعر ٢٠ والكمية ٣ وملاحظات هاتف جديد',
            }
            assert.equal(await draft.inputValue(), examples[locale])
            await page.locator('#voice-to-form [data-vtf-review]').click()
            const results = page.locator('#voice-to-form [data-vtf-results] label')
            await results.first().waitFor({ timeout: 2000 })
            assert.equal(await results.count(), 4)
            const replacement = locale === 'en' ? 'Pixel 9' : 'بيكسل ٩'
            await draft.fill(
                examples[locale].replace(locale === 'en' ? 'iPhone 15 Pro' : 'Blue Rose', replacement),
            )
            assert.equal(await results.count(), 0, 'editing the draft clears the previous review')
            await page.locator('#voice-to-form [data-vtf-review]').click()
            assert.deepEqual(
                await results.locator('bdi').allTextContents(),
                locale === 'en' ? [replacement, '3500', '1', 'هاتف جديد'] : [replacement, '20', '3', 'هاتف جديد'],
            )
            assert.deepEqual(
                await results
                    .locator('input[type=checkbox]')
                    .evaluateAll((boxes) => boxes.map((box) => box.checked)),
                [true, true, true, true],
            )
            await snap('voice-to-form-review')
            await page.locator('#voice-to-form [data-vtf-apply]').click()
            const targets = Object.fromEntries(
                await page
                    .locator('[data-voice-form-target]')
                    .evaluateAll((nodes) => nodes.map((node) => [node.dataset.voiceFormTarget, node.value])),
            )
            assert.deepEqual(targets, {
                name: replacement,
                price: locale === 'en' ? '3500' : '20',
                quantity: locale === 'en' ? '1' : '3',
                notes: 'هاتف جديد',
            })
            assert.equal(await draft.inputValue(), '')
            await page.locator('#voice-to-form [type=submit]').click()
            assert.deepEqual(await page.locator('#snapshot dd').allTextContents(), Object.values(targets))

            // Both modes keep the page locale and listen in both languages.
            await page.locator('#show-dictation').click()
            assert.equal(await page.locator('#dictation-language-control').isVisible(), true)
            await page.locator('#show-form').click()
            assert.equal(await page.locator('#dictation-language-control').isVisible(), false)
            const switchedFormOptions = JSON.parse(
                await page.locator('#voice-to-form [data-voice-input]').getAttribute('data-voice-input'),
            )
            assert.equal(switchedFormOptions.language, locale, 'form remains on the page locale')
            assert.deepEqual(switchedFormOptions.languages.slice().sort(), ['ar', 'en'])
            await page.locator('#load-example').click()
            assert.equal(await draft.inputValue(), examples[locale])
            await page.locator('[data-vtf-review]').click()
            assert.equal(await results.count(), 4)
            assert.equal(await results.locator('input:checked').count(), 0)
            assert.equal(await page.locator('[data-vtf-apply]').isDisabled(), true)
            await results.first().locator('input').check()
            await page.locator('[data-vtf-apply]').click()
            assert.equal(
                await page.locator('[data-voice-form-target=name]').inputValue(),
                locale === 'en' ? 'iPhone 15 Pro' : 'Blue Rose',
            )
            assert.equal(await page.locator('[data-voice-form-target=notes]').inputValue(), targets.notes)
            await page.locator('#show-dictation').click()
            await page.locator('#show-form').click()
            assert.equal(await page.locator('#dictation-language-control').isVisible(), false)
            await page.locator('#reset-product').click()
            assert.equal(await page.locator('#snapshot').isVisible(), false)
            assert.deepEqual(
                await page
                    .locator('[data-voice-form-target]')
                    .evaluateAll((nodes) => nodes.map((node) => node.value)),
                ['', '', '', ''],
            )

            // The voice-to-form draft uses the same actual microphone runtime.
            const draftTrigger = page.locator('#voice-to-form [data-voice-trigger]')
            await draftTrigger.click()
            await page
                .locator('.fvi-inline[data-state="listening"],.fvi-warning:not(:empty)')
                .first()
                .waitFor({ timeout: 75000 })
            assert.equal(await page.locator('.fvi-warning').textContent(), '')
            await page.waitForFunction(
                () => document.querySelector('#voice-to-form .fvi-partial')?.textContent?.trim().length,
                null,
                { timeout: 9000 },
            )
            await page.waitForFunction(
                () => document.querySelector('#voice-to-form fvi-voice-to-form')?.hasAttribute('data-vtf-listening'),
                null,
                { timeout: 12000 },
            )
            assert.equal(await page.locator('#voice-to-form').getAttribute('data-vtf-listening'), '')
            if (locale === 'ar') {
                assert.equal(
                    await page.locator('#voice-to-form .example').evaluate((node) => getComputedStyle(node).display),
                    'none',
                    'the mobile example card gives room to see the form while speaking',
                )
            }
            await snap('voice-to-form-listening')
            await page.waitForTimeout(550)
            await page.locator('[data-voice-action="stop"]').click()
            await page.locator('.fvi-inline').waitFor({ state: 'detached', timeout: 9000 })
            await page.waitForFunction(
                () => !document.querySelector('#voice-to-form')?.hasAttribute('data-vtf-listening'),
            )
            const dictatedDraft = await draft.inputValue()
            console.log(locale, 'voice-to-form draft', dictatedDraft)
            const voiceValues = await page
                .locator('[data-voice-form-target]')
                .evaluateAll((nodes) => nodes.map((node) => node.value))
            assert.equal(await page.locator('#snapshot').isVisible(), false, 'stopping must not save the demo form')
            if (!dictatedDraft) {
                const messages = JSON.parse(await page.locator('fvi-voice-to-form').getAttribute('data-messages'))
                assert.equal(await page.locator('[data-vtf-status]').textContent(), messages.autoApplied)
                assert.ok(voiceValues.some(Boolean), 'recognized values apply automatically when stopping')
                assert.equal(await page.locator('[data-vtf-preview]').count(), 0)
            } else {
                assert.match(dictatedDraft, pattern)
                assert.ok(
                    await page.locator('#voice-to-form [data-vtf-review]').isVisible() ||
                    await page.locator('#voice-to-form [data-vtf-apply]').isVisible(),
                    'uncertain or unmatched speech remains available for review',
                )
                await page.locator('#voice-to-form [data-vtf-clear]').click()
                assert.equal(await draft.inputValue(), '')
            }

            await page.locator('#show-dictation').click()
            assert.equal(await page.locator('#dictation').isVisible(), true)
            assert.equal(await page.locator('#voice-to-form').isVisible(), false)
            assert.equal(await page.locator('#dictation-language-control').isVisible(), true)
            const mixedExamples = page.locator('#dictation [data-bilingual-examples]')
            const mixedCopy = await mixedExamples.textContent()
            assert.match(mixedCopy, /أريد شراء iPhone 15 Pro باللون الأسود/u)
            assert.match(mixedCopy, /طلبت عطر Blue Rose من المتجر اليوم/u)
            assert.match(mixedCopy, /جرب Zoom ثم Teams من فضلك/u)
            assert.match(mixedCopy, /Speak naturally.*short English names|تكلّم بطبيعتك.*أسماء إنجليزية قصيرة/u)
            assert.match(mixedCopy, /names and numbers before inserting|الأسماء والأرقام قبل إدراجها/u)
            assert.doesNotMatch(mixedCopy, /pause briefly|توقّف قليلًا/u)
            assert.deepEqual(
                await mixedExamples.locator('bdi[lang=en]').allTextContents(),
                ['iPhone 15 Pro', 'Blue Rose', 'Zoom', 'Teams'],
                'English names are isolated inside the Arabic examples',
            )
            for (const id of ['title', 'notes']) {
                const field = page.locator('#' + id)
                const singleField = page.locator('#dictation .field').filter({ has: field })
                const singleOptions = JSON.parse(await singleField.getAttribute('data-voice-input'))
                assert.equal(singleOptions.language, locale)
                assert.deepEqual(singleOptions.languages.slice().sort(), ['ar', 'en'], 'single-field dictation listens in both languages')
                const trigger = singleField.locator('[data-voice-trigger]')
                await trigger.click()
                await page
                    .locator('.fvi-inline[data-state="listening"],.fvi-warning:not(:empty)')
                    .first()
                    .waitFor({ timeout: 75000 })
                assert.equal(await page.locator('.fvi-warning').textContent(), '')
                await page.waitForFunction(
                    () => document.querySelector('.fvi-partial')?.textContent?.trim().length,
                    null,
                    { timeout: 9000 },
                )
                await snap(id)
                assert.equal(await field.inputValue(), '')
                assert.equal(await page.locator('dialog[open]').count(), 0)
                await page.waitForTimeout(550)
                await page.locator('[data-voice-action="stop"]').click()
                await page.locator('.fvi-inline').waitFor({ state: 'detached', timeout: 9000 })
                const inserted = await field.inputValue()
                console.log(locale, id, inserted)
                assert.match(inserted, pattern)
                await page.locator('[data-voice-action="undo"]').click()
                assert.equal(await field.inputValue(), '')
            }
            const hints = locale === 'en'
                ? ['Price', 'السعر', 'سعر', 'بسعر', 'سعره', 'Quantity', 'الكمية', 'كمية']
                : ['السعر', 'سعر', 'بسعر', 'سعره', 'الكمية', 'كمية']
            const starts = await page.evaluate(() => window.recognitionStarts)
            assert.deepEqual(
                starts.slice(0, 2).map(({ language }) => language).sort(),
                ['ar', 'en'],
                'voice to form starts both recognizers in either UI locale',
            )
            assert.deepEqual(
                starts.find(({ language }) => language === 'ar').hints,
                hints,
                'Arabic form hints include the expanded price aliases',
            )
            assert.deepEqual(
                starts.slice(2).map(({ language }) => language).sort(),
                ['ar', 'ar', 'en', 'en'],
                'each single-field recording starts Arabic and English together',
            )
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
