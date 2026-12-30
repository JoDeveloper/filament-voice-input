import type { VoiceConfig, VoiceOptions, InsertMode } from '../types'
import { isArabicLanguage, requiresNumericReview } from '../languages/TextProcessor'
import { spokenNumbers } from '../arabic/SpokenNumbers'
import { button, el, icon } from './elements'
import type { FieldAdapter } from '../adapters/FieldAdapter'
import { LivePreview } from './LivePreview'
import { liveForms } from '../voice-to-form/live-fields'
import { VoiceWaveform } from './VoiceWaveform'

interface LivewireHooks {
    hook(name: 'morph.removing', listener: (event: { el: Element; skip(): void }) => void): () => void
    hook(name: 'morph.updating', listener: (event: { el: Element; toEl: Element }) => void): () => void
}

interface Actions {
    cancel(): void
    pause(): void
    resume(): void
    stop(): void
    again(language: string): void
    insert(text: string, mode: InsertMode): void
}

/** The session UI stays in the form's layout, including inside Filament actions. */
export class VoiceDialog {
    private activeLanguages: string[]
    private root = el('div', 'inline')
    private wrapper?: HTMLElement
    private mirror?: LivePreview
    private stopButton?: HTMLButtonElement
    private icons: VoiceConfig['icons']
    private title = el('h2', 'title')
    private network = el('div', 'notice')
    private hint = el('div', 'hint')
    private content = el('div', 'content')
    private controls = el('div', 'controls')
    private warning = el('div', 'warning')
    private language = el('span', 'language')
    private timer = el('span', 'time')
    private waveform = new VoiceWaveform()
    private partial = el('div', 'partial')
    private spoken = el('span', 'spoken')
    private announcement?: number
    private progress = el('progress', 'progress')
    private download = el('div', 'download')
    private pauseButton = el('button')
    private messages: Record<string, string>
    private controller = new AbortController()

    constructor(
        config: VoiceConfig,
        private options: VoiceOptions,
        private actions: Actions,
        private field?: FieldAdapter,
        private trigger?: HTMLButtonElement,
    ) {
        this.activeLanguages = [options.language]
        const { root, title, network, hint, content, controls, warning, timer } = this
        this.messages = config.messages
        this.icons = config.icons
        const input = field?.element
        const single = input instanceof HTMLInputElement
        const multiline = input instanceof HTMLTextAreaElement
        this.wrapper = input?.closest<HTMLElement>('.fi-input-wrp') ?? undefined
        const anchor = this.wrapper ?? trigger ?? input
        if (field?.preview && (single || multiline)) {
            this.mirror = new LivePreview(field, options, this.partial)
            // Typing takes over from dictation before the browser edits the native field.
            input.addEventListener(
                'beforeinput',
                () => {
                    if (input.classList.contains('fvi-preview-source')) actions.cancel()
                },
                { signal: this.controller.signal },
            )
        }
        root.dataset.kind = single ? 'input' : multiline ? 'textarea' : 'editor'
        root.id = 'fvi-session'
        root.setAttribute('role', 'group')
        root.setAttribute('wire:ignore', '')
        trigger?.classList.add('fvi-active-trigger')
        trigger?.setAttribute('aria-controls', root.id)
        trigger?.setAttribute('aria-expanded', 'true')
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
        this.partial.dir = 'auto'
        this.spoken.setAttribute('aria-live', 'polite')
        this.spoken.setAttribute('aria-atomic', 'true')
        this.spoken.dir = 'auto'
        heading.append(this.spoken)
        root.append(heading, network, hint, content, warning, controls)
        document.addEventListener(
            'keydown',
            (event) => {
                if (event.key !== 'Escape' || event.isComposing) return
                const target = event.target
                if (
                    target instanceof Element &&
                    target !== document.body &&
                    target !== input &&
                    target !== this.trigger &&
                    !this.stopButton?.contains(target) &&
                    !root.contains(target)
                )
                    return
                event.preventDefault()
                event.stopPropagation()
                actions.cancel()
            },
            { capture: true, signal: this.controller.signal },
        )
        const connection = () => {
            network.textContent = navigator.onLine ? '' : this.messages.disconnected
        }
        for (const event of ['online', 'offline'])
            window.addEventListener(event, connection, { signal: this.controller.signal })
        connection()
        if (anchor) anchor.after(root)
        else document.body.append(root)
        this.preparing()
        if (input) this.preserveDuringRefresh(input)
    }

    private preserveDuringRefresh(input: HTMLElement) {
        const livewire = (window as Window & { Livewire?: LivewireHooks }).Livewire
        if (!livewire?.hook) return
        // These nodes were added by the client. A normal refresh omits them from server HTML.
        // Never skip a form control or ancestor. Replacements still invalidate the session.
        const remove = livewire.hook('morph.removing', ({ el, skip }) => {
            if (
                el === this.root ||
                el === this.trigger ||
                el === this.stopButton ||
                el === this.mirror?.element
            )
                skip()
        })
        const update = livewire.hook('morph.updating', ({ el, toEl }) => {
            if (el !== this.wrapper && el !== input && el !== input.parentElement) return
            for (const name of ['fvi-capturing', 'fvi-multiline', 'fvi-preview-host', 'fvi-preview-source'])
                if (el.classList.contains(name)) toEl.classList.add(name)
        })
        this.controller.signal.addEventListener(
            'abort',
            () => {
                remove()
                update()
            },
            { once: true },
        )
    }

    get detached() {
        return !this.root.isConnected || (this.trigger && !this.trigger.isConnected)
    }

    private control(key: string, handler: () => void, caption = '') {
        const label = caption || this.messages[key]
        const node = button(label, key, handler, 'quiet')
        const source = this.icons?.[key]
        if (source) {
            node.replaceChildren(icon(source))
            node.title = label
            node.setAttribute('aria-label', label)
            node.classList.add('fvi-icon-button')
        }
        return node
    }

    private endPreview() {
        this.waveform.stop()
        this.waveform.element.remove()
        this.stopButton?.remove()
        this.stopButton = undefined
        this.mirror?.unmount()
        window.clearTimeout(this.announcement)
        this.announcement = undefined
        this.spoken.textContent = ''
        if (this.wrapper?.contains(this.root)) this.wrapper.after(this.root)
        this.wrapper?.classList.remove('fvi-capturing', 'fvi-multiline')
    }

    private action(key: string, click: () => void, style = '') {
        return button(this.messages[key], key, click, style)
    }

    private screen(state: string, description: string) {
        if (!['listening', 'paused', 'processing'].includes(state)) this.endPreview()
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

    showLanguages(languages: readonly string[]) {
        this.activeLanguages = [...new Set(languages)]
        this.language.textContent = languages.map(language => this.languageLabel(language)).join(' + ')
    }

    preparing() {
        this.screen('preparing', 'privacy')
        this.showLanguages([this.options.language])
        this.partial.lang = this.root.lang
        this.partial.textContent = ''
        this.download.textContent = ''
        this.time(0)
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
        const multiline = this.root.dataset.kind === 'textarea'
        const single = this.root.dataset.kind === 'input' && this.trigger
        if (this.wrapper) {
            this.wrapper.classList.add('fvi-capturing')
            if (multiline) {
                this.wrapper.classList.add('fvi-multiline')
                if (this.root.parentNode !== this.wrapper) this.wrapper.append(this.root)
            }
        }
        if (!this.stopButton) this.mirror?.mount()
        if (!this.mirror) {
            if (!this.partial.textContent) this.partial.textContent = this.messages.speak
            this.content.append(this.partial)
        }
        if (this.options.showWaveform) {
            if (paused) this.waveform.stop()
            else this.waveform.start()
            if (multiline) this.timer.after(this.waveform.element)
            else this.title.before(this.waveform.element)
        }
        const cancel = multiline
            ? this.control('cancel', this.actions.cancel)
            : this.action('cancel', this.actions.cancel, 'quiet')
        this.controls.replaceChildren(cancel)
        if (single) {
            if (!this.stopButton) {
                this.stopButton = this.control('stop', this.actions.stop)
                this.stopButton.classList.add('fvi-stop')
                single.after(this.stopButton)
            }
        } else {
            this.pauseButton = paused
                ? this.control('resume', this.actions.resume)
                : this.control('pause', this.actions.pause)
            this.controls.append(this.pauseButton)
            this.stopButton = this.action('stop', this.actions.stop, 'primary')
            if (multiline) {
                this.stopButton.textContent = this.messages.done || this.messages.stop
                const check = this.icons?.done
                if (check) this.stopButton.prepend(icon(check))
            }
            this.controls.append(this.stopButton)
        }
        const focus = refocus ? this.pauseButton : this.stopButton
        focus.focus({ preventScroll: true })
        this.root.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    }

    processing() {
        this.waveform.stop()
        this.waveform.element.remove()
        this.stopButton?.remove()
        this.screen('processing', 'local')
        if (!this.mirror) this.content.append(this.partial)
    }

    time(seconds: number) {
        this.timer.textContent = [Math.floor(seconds / 60), seconds % 60]
            .map((n) => String(n).padStart(2, '0'))
            .join(':')
    }

    private previewFields(text: string) {
        const field = this.field
        const form = field && liveForms.get(field.element)
        if (!form) return
        const parts = field.preview?.(text, this.options.insertMode)
        form.update(parts ? parts.before + parts.draft + parts.after : text)
    }

    preview(text: string) {
        this.previewFields(text)
        this.partial.lang = text ? this.options.language.replaceAll('_', '-') : this.root.lang
        // Announce at most once per second, using the latest revision of the transcript.
        if (this.announcement === undefined) {
            this.announcement = window.setTimeout(() => {
                this.announcement = undefined
                this.spoken.lang = this.partial.lang
                this.spoken.textContent = this.partial.textContent
            }, 1000)
        }
        if (this.mirror) return this.mirror.update(text)
        this.partial.textContent = text || this.messages.speak
        this.partial.scrollTop = this.partial.scrollHeight
    }

    level(rms: number) {
        if (this.options.showWaveform) this.waveform.level(rms)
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
        this.previewFields(text)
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
        value.rows = 2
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
            this.previewFields(value.value)
            copy.textContent = this.messages.copy
            // A reviewer can supply a number the recognizer missed entirely.
            // Keep any earlier warning and never insert an edited value here.
            if (!numericReview && this.activeLanguages.some(language =>
                requiresNumericReview(value.value, undefined, language)
            )) {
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
            if (!numericReview || !this.activeLanguages.some(isArabicLanguage)) {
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
        const replacingSelection = selected && (mode === 'cursor' || mode === 'replaceSelection')
        const label = mode === 'replace' ? 'replace' : replacingSelection ? 'replaceSelection' : 'insert'
        const main = this.action(label, () => insert(mode), 'primary')
        this.controls.prepend(main)
        if (mode !== 'append') main.after(this.action('append', () => insert('append')))
        if (selected && !replacingSelection)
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
        const restore =
            this.root.contains(document.activeElement) || this.stopButton === document.activeElement
        this.controller.abort()
        this.endPreview()
        this.waveform.dispose()
        this.root.remove()
        this.trigger?.removeAttribute('aria-controls')
        this.trigger?.setAttribute('aria-expanded', 'false')
        this.trigger?.classList.remove('fvi-active-trigger')
        if (restore) this.trigger?.focus({ preventScroll: true })
    }
}
