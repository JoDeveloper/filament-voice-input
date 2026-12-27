import { AudioCapture } from './audio/AudioCapture'
import { ArabicTextProcessor } from './arabic/ArabicTextProcessor'
import { BrowserCompatibility } from './BrowserCompatibility'
import { RecognitionSession } from './RecognitionSession'
import { emit, extensions } from './extensions'
import { VoiceDialog } from './ui/VoiceDialog'
import { errorCode, notify } from './ui/elements'
import type { FieldAdapter } from './adapters/FieldAdapter'
import type { ModelManager } from './models/ModelManager'
import type { InsertMode, SpeechEngine, VoiceConfig, VoiceOptions } from './types'

export class Dictation {
    private session?: RecognitionSession
    private dialog?: VoiceDialog
    private engine?: SpeechEngine
    private engineName?: string
    private field?: FieldAdapter
    private options?: VoiceOptions
    private identity?: string
    private idle?: number
    private safety?: number
    private committed = false
    private closing = false

    constructor(
        private config: VoiceConfig,
        private models: ModelManager,
    ) {}

    async reset() {
        if (this.field || this.closing) throw new Error('conflict')
        await this.release()
    }

    private async release() {
        clearTimeout(this.idle)
        const engine = this.engine
        this.engine = undefined
        this.engineName = undefined
        await engine?.dispose()
    }

    private key(element: HTMLElement) {
        return JSON.stringify([
            element.id,
            element.getAttribute('name'),
            element.closest('[wire\\:key]')?.getAttribute('wire:key'),
            element.closest('[wire\\:id]')?.getAttribute('wire:id'),
            ...element
                .getAttributeNames()
                .filter((a) => a.startsWith('wire:model'))
                .map((a) => element.getAttribute(a)),
            element.closest('[data-voice-input]')?.getAttribute('data-voice-input'),
        ])
    }

    private valid() {
        const el = this.field?.element
        return (
            el &&
            el.getClientRects().length &&
            !el.closest('[hidden],[inert],[aria-hidden="true"]') &&
            getComputedStyle(el).visibility === 'visible' &&
            this.field?.valid() &&
            this.key(el) === this.identity
        )
    }

    open(field: FieldAdapter, options: VoiceOptions) {
        const messages = this.config.messages
        if (this.field || this.closing) return notify(messages.conflict)
        const issue = BrowserCompatibility.issue()
        if (issue) {
            emit(field.element, 'error', { code: issue })
            return notify(messages[issue])
        }
        clearTimeout(this.idle)
        this.field = field
        this.identity = this.key(field.element)
        this.options = options
        this.committed = false
        this.dialog = new VoiceDialog(this.config, options, {
            cancel: () => {
                void this.close()
            },
            pause: () => this.session?.pause(),
            resume: () => this.session?.resume(),
            stop: () => {
                void this.session?.stop()
            },
            again: (language) => {
                options.language = language
                void this.record()
            },
            insert: (text, mode) => this.insert(text, mode),
        })
        this.safety = window.setInterval(() => {
            if (this.valid()) return
            if (this.session) void this.close()
            else this.dialog?.warn('invalidField')
        }, 250)
        if (options.languages.length > 1) this.dialog.choose()
        else void this.record()
    }

    private async record() {
        const { dialog, options, field } = this
        if (!dialog || !options || !field || this.session || !this.valid()) return
        const element = field.element
        try {
            dialog.preparing()
            if (this.engine && this.engineName !== options.engine) await this.release()
            if (dialog !== this.dialog) return
            const create = extensions.engines.get(options.engine)
            if (!create) throw new Error('unsupported')
            this.engine ??= create(this.models)
            this.engineName = options.engine
            const session = new RecognitionSession(this.engine, new AudioCapture(), options, {
                state: (state) => {
                    if (this.session !== session) return
                    if (state === 'preparing') emit(element, 'model-loading')
                    else if (state === 'ready') {
                        dialog.ready()
                        emit(element, 'model-ready', { language: options.language })
                    } else if (state === 'listening') {
                        dialog.recording(false)
                        emit(element, paused ? 'resumed' : 'started')
                        paused = false
                    } else if (state === 'paused') {
                        dialog.recording(true)
                        emit(element, 'paused')
                        paused = true
                    } else if (state === 'processing') dialog.processing()
                },
                progress: (loaded, total) => {
                    dialog.progressValue(loaded, total)
                    emit(element, 'model-progress', { loaded, total })
                },
                level: (rms) => dialog.level(rms),
                time: (seconds) => dialog.time(seconds),
                partial: (text) => {
                    dialog.preview(text)
                    emit(element, 'partial', { length: text.length })
                },
                error: (error) => {
                    if (this.session === session) this.fail(error)
                },
                final: (raw) => {
                    if (this.session !== session) return
                    let text = ArabicTextProcessor.process(raw, options)
                    for (const processor of extensions.processors) text = processor(text, options)
                    this.session = undefined
                    emit(element, 'completed', { length: text.length })
                    dialog.review(text, raw, field.hasSelection, session.reachedLimit)
                    if (!options.reviewBeforeInsert && navigator.onLine) this.insert(text, options.insertMode)
                },
            })
            let paused = false
            this.session = session
            await session.start()
        } catch (error) {
            if (dialog === this.dialog) this.fail(error)
        }
    }

    private fail(error: unknown) {
        this.session = undefined
        const code = errorCode(error, this.config.messages)
        this.dialog?.error(code)
        if (this.options?.debug) console.warn('[voice-input]', code)
        if (this.field) {
            emit(this.field.element, 'error', { code })
            for (const handler of extensions.errors) handler(code, this.field.element)
        }
        void this.release()
    }

    private insert(text: string, mode: InsertMode) {
        const {
            field,
            dialog,
            options,
            config: { messages },
        } = this
        if (!field || !dialog || !options || this.session || this.committed) return
        if (!this.valid()) return dialog.warn('invalidField')
        if (!text.trim()) return dialog.warn('noSpeech')
        // Keep the editable transcript in memory. Never queue a network action on reconnect.
        if (!navigator.onLine) return dialog.warn('disconnected')
        if (
            options.confirmBeforeReplace &&
            ((mode === 'replace' && field.value) ||
                (['cursor', 'replaceSelection'].includes(mode) && field.hasSelection)) &&
            !window.confirm(messages.confirm)
        )
            return
        try {
            this.committed = true
            const strategy = extensions.strategies.get(mode)
            const undo = strategy ? strategy(field, text, mode) : field.insert(text, mode)
            emit(field.element, 'inserted', { mode, length: text.length })
            void this.close(false)
            field.element.focus({ preventScroll: true })
            notify(messages.inserted, undo, messages.undo)
        } catch (error) {
            this.committed = false
            dialog.warn(errorCode(error, messages))
        }
    }

    interrupt() {
        if (!this.session) return
        const session = this.session
        this.session = undefined
        void session.cancel()
        this.fail(new Error('interrupted'))
    }

    async close(cancelled = true) {
        if (!this.field || this.closing) return
        this.closing = true
        clearInterval(this.safety)
        const { field, session, options } = this
        this.dialog?.close()
        this.dialog = undefined
        this.field = undefined
        this.session = undefined
        this.identity = undefined
        this.options = undefined
        try {
            if (cancelled) emit(field.element, 'cancelled')
            if (session) await session.cancel()
            if (options?.privacyMode || !options?.idleTimeout || session) await this.release()
            else
                this.idle = window.setTimeout(() => {
                    void this.release()
                }, options.idleTimeout * 1000)
        } finally {
            this.closing = false
        }
    }
}
