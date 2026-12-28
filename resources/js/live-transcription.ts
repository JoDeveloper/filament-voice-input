import type { FieldAdapter } from '../../vendor/jodeveloper/filament-voice-input/types/adapters/FieldAdapter'
import type { VoiceOptions } from '../../vendor/jodeveloper/filament-voice-input/types/types'
import { LivePreview } from './LivePreview'

/** Interim words only exist in the preview. The base plugin still owns final insertion. */
class LiveTranscription {
    private readonly partial = document.createElement('div')
    private readonly spoken = document.createElement('span')
    private readonly mirror?: LivePreview
    private announcement?: number

    constructor(
        field: FieldAdapter,
        private readonly options: Readonly<VoiceOptions>,
    ) {
        this.partial.className = 'fvi-partial'
        this.partial.dir = 'auto'
        this.spoken.className = 'fvi-spoken'
        this.spoken.dir = 'auto'
        this.spoken.setAttribute('aria-live', 'polite')
        this.spoken.setAttribute('aria-atomic', 'true')
        if (
            field.preview &&
            (field.element instanceof HTMLInputElement || field.element instanceof HTMLTextAreaElement)
        )
            this.mirror = new LivePreview(field, options, this.partial)
    }

    get element() {
        return this.mirror?.element ?? this.partial
    }

    mount(content: HTMLElement) {
        this.spoken.lang = this.partial.lang = this.options.language.replaceAll('_', '-')
        content.append(this.spoken)
        if (this.mirror) this.mirror.mount()
        else content.append(this.partial)
    }

    update(text: string) {
        if (this.mirror) this.mirror.update(text)
        else {
            this.partial.textContent = text
            this.partial.scrollTop = this.partial.scrollHeight
        }
        if (this.announcement === undefined) {
            this.announcement = window.setTimeout(() => {
                this.announcement = undefined
                this.spoken.textContent = this.partial.textContent
            }, 1000)
        }
    }

    unmount() {
        window.clearTimeout(this.announcement)
        this.announcement = undefined
        this.mirror?.unmount()
        this.partial.remove()
        this.spoken.remove()
        this.partial.textContent = this.spoken.textContent = ''
    }
}

type VoiceRuntime = {
    createPreview?: (field: FieldAdapter, options: Readonly<VoiceOptions>) => LiveTranscription | undefined
}

function register() {
    const runtime = (window as Window & { FilamentVoiceInput?: VoiceRuntime }).FilamentVoiceInput
    if (!runtime || !('createPreview' in runtime)) return
    runtime.createPreview = (field, options) =>
        document.querySelector('template[data-voice-input-pro]')
            ? new LiveTranscription(field, options)
            : undefined
}

if (document.readyState === 'loading' || document.readyState === 'interactive')
    document.addEventListener('DOMContentLoaded', register, { once: true })
document.addEventListener('livewire:navigated', register)
register()
