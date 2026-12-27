import type { VoiceConfig, VoiceOptions, InsertMode } from '../types'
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
        this.title.textContent = this.messages[state]
        this.hint.textContent = this.messages[description]
        this.warning.textContent = ''
        this.timer.hidden = !this.options.showTimer || !['listening', 'paused'].includes(state)
        this.content.replaceChildren()
        this.controls.replaceChildren(this.action('cancel', this.actions.cancel, 'quiet'))
    }

    choose() {
        this.screen('language', 'privacy')
        const select = el('select', 'select')
        select.setAttribute('aria-label', this.messages.language)
        for (const lang of new Set([this.options.language, ...this.options.languages])) {
            select.add(new Option(lang === 'ar' ? this.messages.arabic : lang, lang))
        }
        this.content.append(select)
        this.controls.prepend(this.action('startNow', () => this.actions.again(select.value), 'primary'))
        select.focus()
    }

    preparing() {
        this.screen('preparing', 'privacy')
        this.language.textContent = this.options.language === 'ar' ? this.messages.arabic : this.options.language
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

    review(text: string, raw: string, selected: boolean, limit: boolean) {
        this.screen('review', 'reviewHint')
        if (limit) this.warn('maximum')
        const value = el('textarea', 'transcript')
        value.setAttribute('aria-label', this.messages.review)
        value.dir = 'auto'
        value.rows = 5
        value.value = text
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
        value.addEventListener('input', () => {
            copy.textContent = this.messages.copy
        })
        tools.append(
            copy,
            this.action('again', () => this.actions.again(this.options.language), 'quiet'),
        )
        if (text !== raw)
            tools.append(
                this.action(
                    'restore',
                    () => {
                        value.value = raw
                        value.focus()
                    },
                    'quiet',
                ),
            )
        this.content.append(value, tools)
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
        this.controls.prepend(this.action('retry', () => this.actions.again(this.options.language), 'primary'))
        this.controls.querySelector('button')?.focus()
    }

    close() {
        this.controller.abort()
        this.root.close()
        this.root.remove()
    }
}
