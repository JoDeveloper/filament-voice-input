import { BilingualEngine } from './engines/BilingualEngine'
import { AudioCapture } from './audio/AudioCapture'
import {
    captureFieldIdentity,
    isSameFieldIdentity,
    type FieldAdapter,
    type FieldIdentity,
} from './adapters/FieldAdapter'
import { processTranscript, requiresNumericReview } from './languages/TextProcessor'
import { BrowserCompatibility } from './BrowserCompatibility'
import { RecognitionSession } from './RecognitionSession'
import { defaultEngine, emit, extensions } from './extensions'
import { VoiceDialog } from './ui/VoiceDialog'
import { errorCode, notify } from './ui/elements'
import { liveForms, type LiveFields } from './voice-to-form/live-fields'
import type { ModelManager } from './models/ModelManager'
import type { InsertMode, SpeechEngine, VoiceConfig, VoiceOptions } from './types'

export class Dictation {
    private session?: RecognitionSession
    private dialog?: VoiceDialog
    private engine?: SpeechEngine
    private engineName?: string
    private preparing?: Promise<void>
    private formFields?: string
    private field?: FieldAdapter
    private options?: VoiceOptions
    private identity?: FieldIdentity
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

    /** Prepare the built-in model only. A user action still owns session and microphone startup. */
    async preload(options: VoiceOptions, signal: AbortSignal) {
        if (this.field || this.engine || this.closing || signal.aborted) return
        const engine = this.usesBilingualEngine(options)
            ? new BilingualEngine(this.models)
            : defaultEngine(this.models)
        this.engine = engine
        this.engineName = options.engine
        this.preparing = engine
            .initialize({
                signal,
                cache: true,
                onProgress: (loaded, total) => {
                    if (this.engine === engine && this.field && this.dialog) {
                        this.dialog.progressValue(loaded, total)
                        emit(this.field.element, 'model-progress', { loaded, total })
                    }
                },
                onPartial: () => {},
            })
            .then(() => {
                if (this.engine === engine && !signal.aborted) return engine.loadModel(options.language)
            })
        try {
            await this.preparing
            if (this.engine === engine && !this.field)
                this.idle = window.setTimeout(() => void this.release(), options.idleTimeout * 1000)
        } catch (error) {
            if (this.engine === engine) await this.release()
            throw error
        } finally {
            if (this.engine === engine) this.preparing = undefined
        }
    }

    private detachEngine() {
        clearTimeout(this.idle)
        const engine = this.engine
        this.engine = undefined
        this.engineName = undefined
        this.preparing = undefined
        return engine
    }

    private async release() {
        await this.detachEngine()?.dispose()
    }

    private usesBilingualEngine(options: VoiceOptions): boolean {
        const languages = new Set(options.languages.map((language) => language.toLowerCase().split(/[-_]/u)[0]))
        return (
            extensions.engines.get(options.engine) === defaultEngine &&
            languages.size === 2 &&
            languages.has('ar') &&
            languages.has('en')
        )
    }

    private valid() {
        const el = this.field?.element
        return (
            el &&
            el.getClientRects().length &&
            !el.closest('[hidden],[inert],[aria-hidden="true"]') &&
            getComputedStyle(el).visibility === 'visible' &&
            this.field?.valid() &&
            !!this.identity &&
            isSameFieldIdentity(el, this.identity)
        )
    }

    open(field: FieldAdapter, options: VoiceOptions, trigger?: HTMLButtonElement, diagnostic = false) {
        const messages = this.config.messages
        if (this.field || this.closing) return notify(messages.conflict)
        const issue = BrowserCompatibility.issue()
        if (issue) {
            emit(field.element, 'error', { code: issue })
            return notify(messages[issue])
        }
        clearTimeout(this.idle)
        this.field = field
        this.identity = captureFieldIdentity(field.element)
        this.options = options
        this.formFields = this.usesBilingualEngine(options) && field.element.matches('[data-vtf-draft]')
            ? field.element.closest<HTMLElement>('fvi-voice-to-form')?.dataset.fields
            : undefined
        this.committed = false
        this.dialog = new VoiceDialog(
            this.config,
            options,
            {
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
                    // Diagnostics exercise only the model confirmed in the picker.
                    if (diagnostic) options.languages = [language]
                    void this.record()
                },
                insert: (text, mode) => {
                    const warning = this.insert(text, mode)
                    if (warning) this.dialog?.warn(warning)
                },
            },
            field,
            trigger,
        )
        this.safety = window.setInterval(() => {
            if (this.dialog?.detached) return void this.close()
            if (this.valid()) return
            if (this.session || this.preparing) void this.close()
            else this.dialog?.warn('invalidField')
        }, 250)
        if ((diagnostic || !this.usesBilingualEngine(options)) && options.languages.length > 1) this.dialog.choose()
        else void this.record()
    }

    private async record() {
        const { dialog, options, field } = this
        if (!dialog || !options || !field || this.session || !this.valid()) return
        const element = field.element
        try {
            dialog.preparing()
            if (this.engine && (this.engineName !== options.engine ||
                (this.engine instanceof BilingualEngine) !== this.usesBilingualEngine(options))) await this.release()
            if (this.preparing) await this.preparing
            if (dialog !== this.dialog) return
            if (!this.valid()) return void this.close()
            const create = extensions.engines.get(options.engine)
            if (!create) throw new Error('unsupported')
            this.engine ??= this.usesBilingualEngine(options) ? new BilingualEngine(this.models) : create(this.models)
            if (this.engine instanceof BilingualEngine) {
                this.engine.fields = this.formFields ? JSON.parse(this.formFields) : []
                this.engine.maxDuration = options.maxDuration
            }
            this.engineName = options.engine
            const session = new RecognitionSession(this.engine, new AudioCapture(), options, {
                state: (state) => {
                    if (this.session !== session) return
                    if (state === 'preparing') emit(element, 'model-loading')
                    else if (state === 'ready') {
                        if (this.engine instanceof BilingualEngine) {
                            const languages = this.engine.recordingLanguages
                            dialog.showLanguages(languages)
                            if (languages.length === 1) options.language = languages[0]
                        }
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
                final: (raw, originalText) => {
                    if (this.session !== session) return
                    let text = processTranscript(raw, options)
                    for (const processor of extensions.processors) text = processor(text, options)
                    const reviewLanguages =
                        this.engine instanceof BilingualEngine && this.engine.recordingLanguages.length
                            ? this.engine.recordingLanguages
                            : [options.language]
                    const numericReview = originalText !== undefined ||
                        reviewLanguages.some(language => requiresNumericReview(raw, text, language))
                    this.session = undefined
                    emit(element, 'completed', { length: text.length })
                    if (this.dialog !== dialog) return
                    // Review destructive changes in place. An explicit Replace
                    // action in that row is itself the user's confirmation.
                    const mode = options.insertMode
                    const replaces =
                        options.confirmBeforeReplace &&
                        ((mode === 'replace' && !!field.value) ||
                            ((mode === 'cursor' || mode === 'replaceSelection') && field.hasSelection))
                    // A fresh form recording validates each number against its target.
                    // Keep conflicting readings and drafts containing typed text for review.
                    const form = !field.value && originalText === undefined ? liveForms.get(element) : undefined
                    let warning: string | undefined
                    if (
                        !options.reviewBeforeInsert &&
                        (!numericReview || form) &&
                        !replaces &&
                        navigator.onLine &&
                        !session.reachedLimit
                    ) {
                        warning = this.insert(text, mode, form)
                        if (!warning) return
                    }
                    dialog.review(
                        text,
                        raw,
                        field.hasSelection,
                        session.reachedLimit,
                        numericReview,
                        originalText,
                    )
                    if (warning) dialog.warn(warning)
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

    private insert(text: string, mode: InsertMode, form?: LiveFields): string | undefined {
        const {
            field,
            dialog,
            options,
            config: { messages },
        } = this
        if (!field || !dialog || !options || this.session || this.committed) return
        if (!this.valid() || dialog.detached) return 'invalidField'
        if (!text.trim()) return 'noSpeech'
        // Keep the editable transcript in memory. Never queue a network action on reconnect.
        if (!navigator.onLine) return 'disconnected'
        try {
            this.committed = true
            const strategy = extensions.strategies.get(mode)
            const originalIdentity = this.identity
            const undo = strategy ? strategy(field, text, mode) : field.insert(text, mode)
            // Public strategies may keep their own editor or DOM references.
            // Guard every undo callback with the original field identity so a
            // Livewire rebind cannot undo into a replacement field with the
            // same value.
            const guardedUndo = () => {
                if (!originalIdentity || !isSameFieldIdentity(field.element, originalIdentity)) return
                undo()
            }
            // Only the automatic insertion path can authorize this exact final draft.
            // The public inserted event alone must never authorize a form update.
            if (form && liveForms.get(field.element) === form && field.value === text) form.finalText = text
            emit(field.element, 'inserted', { mode, length: text.length })
            void this.close(false)
            // Leave focus on the microphone after Stop. An undo for the temporary
            // draft cannot undo changes to the form.
            if (!form?.finalText) {
                field.element.focus({ preventScroll: true })
                notify(messages.inserted, guardedUndo, messages.undo)
            }
        } catch (error) {
            this.committed = false
            return errorCode(error, messages)
        }
    }

    interrupt() {
        if (this.preparing && this.field) {
            void this.close()
            return
        }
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
        this.formFields = undefined
        this.session = undefined
        this.identity = undefined
        this.options = undefined
        try {
            if (cancelled) emit(field.element, 'cancelled')
            if (session) {
                // Cancellation stops tracks synchronously. Detach this engine before
                // the worker acknowledges shutdown so a new click owns a fresh one.
                const previous = this.detachEngine()
                return session.cancel().finally(() => previous?.dispose())
            }
            if (this.preparing || options?.privacyMode || !options?.idleTimeout) return this.release()
            this.idle = window.setTimeout(() => {
                void this.release()
            }, options.idleTimeout * 1000)
        } finally {
            this.closing = false
        }
    }
}
