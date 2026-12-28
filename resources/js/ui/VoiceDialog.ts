import type { VoiceConfig, VoiceOptions, InsertMode } from '../types'
import { isArabicLanguage, requiresNumericReview } from '../languages/TextProcessor'
import { spokenNumbers } from '../arabic/SpokenNumbers'
import { button, el } from './elements'

interface Actions {
    cancel(): void
    pause(): void
    resume(): void
    stop(): void
    again(language: string): void
    insert(text: string, mode: InsertMode): void
}

export class VoiceDialog {
    private root = el('dialog', 'dialog')
    private title = el('h2', 'title')
    private network = el('div', 'notice')
    private hint = el('div', 'hint')
    private content = el('div', 'content')
    private controls = el('div', 'controls')
    private warning = el('div', 'warning')
    private language = el('span', 'language')
    private timer = el('span', 'time')
    private waveform = el('div', 'wave')
    private partial = el('div', 'partial')
    private progress = el('progress', 'progress')
    private download = el('div', 'download')
    private pauseButton = el('button')
    private levels = Array.from({ length: 40 }, () => el('i'))
    private amplitudes = new Array<number>(40).fill(0)
    private messages: Record<string, string>
    private controller = new AbortController()

    constructor(
        config: VoiceConfig,
        private options: VoiceOptions,
        private actions: Actions,
    ) {
        const { root, title, network, hint, content, controls, warning, timer } = this
        this.messages = config.messages
        root.dir = config.locale.startsWith('ar') ? 'rtl' : 'ltr'
        root.lang = config.locale
        root.setAttribute('aria-labelledby', 'fvi-heading')
        root.setAttribute('aria-describedby', 'fvi-caption')
        title.id = 'fvi-heading'
        title.setAttribute('aria-live', 'polite')
        hint.id = 'fvi-caption'
        timer.dir = 'ltr'
        this.time(0)
        warning.setAttribute('role', 'alert')
        network.setAttribute('role', 'status')
        const heading = el('div', 'heading')
        heading.append(title, timer, this.language)
        this.waveform.setAttribute('aria-hidden', 'true')
        this.waveform.append(...this.levels)
        this.partial.dir = 'auto'
        root.append(heading, network, hint, content, warning, controls)
        root.addEventListener('cancel', (event) => {
            event.preventDefault()
            actions.cancel()
        })
        root.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') event.stopPropagation()
        })
        const connection = () => {
            network.textContent = navigator.onLine ? '' : this.messages.disconnected
        }
        for (const event of ['online', 'offline'])
            window.addEventListener(event, connection, { signal: this.controller.signal })
        connection()
        document.body.append(root)
        this.preparing()
        root.showModal()
    }

    private action(key: string, click: () => void, style = '') {
        return button(this.messages[key], key, click, style)
    }

    private screen(state: string, description: string) {
        this.root.dataset.state = state
        delete this.root.dataset.numericReview
        this.title.textContent = this.messages[state]
        this.hint.textContent = this.messages[description]
        this.warning.textContent = ''
        this.timer.hidden = !this.options.showTimer || !['listening', 'paused'].includes(state)
        this.content.replaceChildren()
        this.controls.replaceChildren(this.action('cancel', this.actions.cancel, 'quiet'))
    }

    private languageLabel(language: string): string {
        const tag = language.replaceAll('_', '-').toLowerCase()
        if (tag === 'ar') return this.messages.arabic
        if (tag === 'en') return this.messages.english || language
        if (tag === 'ar-sd') return this.messages.sudaneseArabic || language
        if (tag === 'ar-gulf') return this.messages.gulfArabic || language
        return language
    }

    choose() {
        this.screen('language', 'privacy')
        const select = el('select', 'select')
        select.setAttribute('aria-label', this.messages.language)
        for (const lang of new Set([this.options.language, ...this.options.languages])) {
            select.add(new Option(this.languageLabel(lang), lang))
        }
        this.content.append(select)
        this.controls.prepend(this.action('startNow', () => this.actions.again(select.value), 'primary'))
        select.focus()
    }

    preparing() {
        this.screen('preparing', 'privacy')
        this.language.textContent = this.languageLabel(this.options.language)
        this.partial.lang = this.root.lang
        this.partial.textContent = ''
        this.download.textContent = ''
        this.time(0)
        this.amplitudes.fill(0)
        this.level(0)
        this.progress.removeAttribute('value')
        this.progress.setAttribute('aria-label', this.messages.downloading)
        this.content.append(this.progress, this.download)
    }

    progressValue(loaded: number, total: number) {
        if (total <= 0) return
        const size = (bytes: number) => (bytes / 1048576).toFixed(1)
        this.progress.max = total
        this.progress.value = loaded
        this.hint.textContent = this.messages.downloading
        this.download.dir = 'ltr'
        this.download.textContent =
            Math.floor((100 * loaded) / total) +
            '%   ·   ' +
            size(loaded) +
            ' / ' +
            size(total) +
            ' ' +
            this.messages.unit
    }

    ready() {
        this.screen('ready', 'privacy')
    }

    recording(paused: boolean) {
        const refocus = this.pauseButton === document.activeElement
        this.screen(paused ? 'paused' : 'listening', 'local')
        if (this.options.showWaveform) this.content.append(this.waveform)
        if (!this.partial.textContent) this.partial.textContent = this.messages.speak
        this.content.append(this.partial)
        this.pauseButton = paused
            ? this.action('resume', this.actions.resume)
            : this.action('pause', this.actions.pause)
        this.controls.prepend(this.action('stop', this.actions.stop, 'stop'), this.pauseButton)
        if (refocus) this.pauseButton.focus()
        else this.controls.querySelector('button')?.focus()
    }

    processing() {
        this.screen('processing', 'local')
        this.content.append(this.partial)
    }

    time(seconds: number) {
        this.timer.textContent = [Math.floor(seconds / 60), seconds % 60]
            .map((n) => String(n).padStart(2, '0'))
            .join(':')
    }

    preview(text: string) {
        this.partial.lang = text ? this.options.language.replaceAll('_', '-') : this.root.lang
        this.partial.textContent = text || this.messages.speak
        this.partial.scrollTop = this.partial.scrollHeight
    }

    level(rms: number) {
        if (!this.options.showWaveform) return
        this.amplitudes.shift()
        this.amplitudes.push(Math.min(1, Math.sqrt(Math.max(0, rms) * 5)))
        this.levels.forEach((bar, i) => {
            bar.style.transform = 'scaleY(' + Math.max(0.06, this.amplitudes[i]) + ')'
        })
    }

    warn(key: string) {
        this.warning.textContent = this.messages[key] || this.messages.processingFailed
    }

    private formatNumber(value: string): string {
        if (this.options.numberStyle === 'arabic')
            return value.replace(/[0-9]/g, (digit) => '٠١٢٣٤٥٦٧٨٩'[Number(digit)])
        if (this.options.numberStyle === 'persian')
            return value.replace(/[0-9]/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)])
        return value
    }

    review(
        text: string,
        raw: string,
        selected: boolean,
        limit: boolean,
        numericReview = false,
        originalRecognition?: string,
    ) {
        this.screen('review', 'reviewHint')
        this.root.dataset.numericReview = numericReview ? 'true' : 'false'
        const hasDifferentRecognition =
            typeof originalRecognition === 'string' && originalRecognition !== text
        this.warning.textContent = [
            limit && this.messages.maximum,
            numericReview && this.messages.numericReview,
            hasDifferentRecognition && this.messages.recognitionMismatch,
        ]
            .filter(Boolean)
            .join(' ')
        const value = el('textarea', 'transcript')
        value.setAttribute('aria-label', this.messages.review)
        value.dir = 'auto'
        value.lang = this.options.language.replaceAll('_', '-')
        value.rows = 5
        value.value = text
        const restoreTarget = hasDifferentRecognition ? (originalRecognition as string) : raw
        if (hasDifferentRecognition) {
            const disagreement = el('div', 'recognition-mismatch')
            disagreement.setAttribute('role', 'note')
            const label = el('strong', '', this.messages.firstReading)
            const reading = el('q', 'recognition-reading', originalRecognition)
            disagreement.append(label, ' ', reading)
            this.content.append(disagreement)
        }
        const suggestions = el('div', 'number-suggestions')
        suggestions.setAttribute('role', 'group')
        suggestions.setAttribute('aria-label', this.messages.numericSuggestions)
        const tools = el('div', 'tools')
        const copy = this.action(
            'copy',
            async () => {
                try {
                    await navigator.clipboard.writeText(value.value)
                    copy.textContent = this.messages.copied
                } catch {
                    value.select()
                    this.warn('copyFailed')
                }
            },
            'quiet',
        )
        const restore = this.action(
            'restore',
            () => {
                value.value = restoreTarget
                value.dispatchEvent(new Event('input', { bubbles: true }))
                value.focus()
            },
            'quiet',
        )
        value.addEventListener('input', () => {
            copy.textContent = this.messages.copy
            // A reviewer can supply a number the recognizer missed entirely.
            // Keep any earlier warning and never insert an edited value here.
            if (!numericReview && requiresNumericReview(value.value, undefined, this.options.language)) {
                numericReview = true
                this.root.dataset.numericReview = 'true'
                this.warning.textContent = [this.warning.textContent, this.messages.numericReview]
                    .filter(Boolean)
                    .join(' ')
                if (!restore.parentNode) tools.append(restore)
            }
            renderNumberSuggestions()
        })
        tools.append(
            copy,
            this.action('again', () => this.actions.again(this.options.language), 'quiet'),
        )
        if (text !== raw || hasDifferentRecognition || numericReview) tools.append(restore)
        const renderNumberSuggestions = () => {
            suggestions.replaceChildren()
            if (!numericReview || !isArabicLanguage(this.options.language)) {
                suggestions.hidden = true
                return
            }
            const current = value.value
            for (const span of spokenNumbers(current)) {
                if (suggestions.childElementCount >= 8) break
                if (!/[\p{L}\s]/u.test(span.raw)) continue
                const formatted = this.formatNumber(span.digits)
                if (span.raw === formatted) continue
                const candidate = el('button', 'number-suggestion')
                candidate.type = 'button'
                candidate.dataset.voiceAction = 'replaceNumber'
                candidate.setAttribute(
                    'aria-label',
                    `${this.messages.numericSuggestion}: ${span.raw} ${this.messages.numericArrow} ${formatted}`,
                )
                candidate.append(
                    el('span', 'number-suggestion-raw', span.raw),
                    el('span', 'number-suggestion-arrow', ' → '),
                    el('span', 'number-suggestion-value', formatted),
                )
                candidate.addEventListener('click', () => {
                    const latest = value.value
                    if (latest !== current) {
                        renderNumberSuggestions()
                        return
                    }
                    value.value = latest.slice(0, span.start) + formatted + latest.slice(span.end)
                    value.dispatchEvent(new Event('input', { bubbles: true }))
                    value.focus()
                })
                suggestions.append(candidate)
            }
            suggestions.hidden = suggestions.childElementCount === 0
        }
        this.content.append(value, suggestions, tools)
        renderNumberSuggestions()
        const insert = (mode: InsertMode) => this.actions.insert(value.value, mode)
        const mode = this.options.insertMode
        const main = this.action(mode === 'replace' ? 'replace' : 'insert', () => insert(mode), 'primary')
        this.controls.prepend(main)
        if (mode !== 'append') main.after(this.action('append', () => insert('append')))
        if (selected)
            this.controls.lastElementChild?.before(
                this.action('replaceSelection', () => insert('replaceSelection')),
            )
        value.focus()
    }

    error(code: string) {
        this.screen('processingFailed', 'privacy')
        this.warn(code)
        this.controls.prepend(
            this.action('retry', () => this.actions.again(this.options.language), 'primary'),
        )
        this.controls.querySelector('button')?.focus()
    }

    close() {
        this.controller.abort()
        this.root.close()
        this.root.remove()
    }
}
