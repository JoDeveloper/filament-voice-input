import { TinyAsrEngine } from './engines/TinyAsrEngine'
import type { ModelManager } from './models/ModelManager'
import { isEligibleTextField, isSensitiveField, type FieldAdapter } from './adapters/FieldAdapter'
import { editorAdapters, adaptTiptap, adaptCodeMirror } from './adapters/Editors'
import type { InsertMode, SpeechEngine, VoiceOptions } from './types'

type EngineFactory = (manager: ModelManager) => SpeechEngine
type FieldFactory = (element: HTMLElement) => FieldAdapter | null
type Processor = (text: string, options: Readonly<VoiceOptions>) => string
type Inserter = (field: FieldAdapter, text: string, mode: InsertMode) => () => void
type ErrorHandler = (code: string, field: HTMLElement) => void

/** Optional local presentation for interim speech. No partial text is published as an event. */
export interface TranscriptPreview {
    readonly element: HTMLElement
    mount(content: HTMLElement): void
    update(text: string): void
    unmount(): void
}
type PreviewFactory = (field: FieldAdapter, options: Readonly<VoiceOptions>) => TranscriptPreview | undefined

export type AttachOptions = Partial<VoiceOptions> & { adapter?: string }

/** Mount on a public editor root, a search input, or an unformatted plain-text control. */
function attach(element: HTMLElement, options: AttachOptions = {}) {
    if (element.closest('[data-voice-input]') || isSensitiveField(element)) throw new Error('invalidField')
    if (options.adapter) {
        if (!extensions.fields.get(options.adapter)?.(element)?.valid()) throw new Error('invalidField')
    } else if (!isEligibleTextField(element)) throw new Error('invalidField')
    const raw = JSON.stringify(options)
    element.dataset.voiceDirect = ''
    element.dataset.voiceInput = raw
    return () => {
        if (element.dataset.voiceInput !== raw) return
        delete element.dataset.voiceInput
        delete element.dataset.voiceDirect
    }
}

export const defaultEngine: EngineFactory = (manager) => new TinyAsrEngine(manager)

export const extensions = {
    attach,
    editors: editorAdapters,
    createPreview: undefined as PreviewFactory | undefined,
    engines: new Map<string, EngineFactory>([['tinyasr', defaultEngine]]),
    fields: new Map<string, FieldFactory>([
        ['tiptap', adaptTiptap],
        ['codemirror', adaptCodeMirror],
    ]),
    processors: new Set<Processor>(),
    strategies: new Map<string, Inserter>(),
    errors: new Set<ErrorHandler>(),
}

export function emit(element: HTMLElement, name: string, detail: Record<string, unknown> = {}) {
    element.dispatchEvent(new CustomEvent('voice-input:' + name, { detail, bubbles: false, composed: false }))
}
