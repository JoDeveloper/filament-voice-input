import { parseTranscript, type VoiceField } from './parser'
import { propose, resolveTarget, type Proposal } from './targets'

// Public dictation events carry lengths only. Keep the transcript local to its draft.
export const liveForms = new WeakMap<HTMLElement, LiveFields>()

/** A recording owns only the empty controls it found at the start. */
export class LiveFields {
    finalText?: string
    private readonly lifetime = new AbortController()
    private readonly initial = new Map<string, Omit<Proposal, 'value'>>()
    private readonly shown = new Map<string, Proposal>()

    constructor(
        private host: HTMLElement,
        private fields: VoiceField[],
        onEdit?: (key: string) => void,
    ) {
        const form = host.closest('form')
        for (const field of fields) {
            const item = resolveTarget(host, field)
            if (!item || item.before || item.target.validity.badInput) continue
            const { target } = item
            // A repeated name cannot be isolated safely in a FormData snapshot.
            if (target.name && form && form.elements.namedItem(target.name) !== target) continue
            this.initial.set(field.key, item)
        }

        const options = { signal: this.lifetime.signal, capture: true }
        // A manual edit, even an explicit clear, takes priority over later partials.
        const manual = (event: Event) => {
            for (const [key, item] of this.initial) {
                if (event.target !== item.target) continue
                this.initial.delete(key)
                if (this.shown.delete(key)) item.target.removeAttribute('data-vtf-preview')
                onEdit?.(key)
            }
        }
        for (const event of ['input', 'change']) (form ?? document).addEventListener(event, manual, options)
        form?.addEventListener(
            'submit',
            (event) => {
                if (!this.shown.size) return
                event.preventDefault()
                event.stopImmediatePropagation()
                host.querySelector<HTMLButtonElement>(
                    '[data-vtf-apply]:not([hidden]), [data-voice-action=stop], [data-voice-action=insert]',
                )?.focus()
            },
            options,
        )
        // FormData can also be constructed without a submit event.
        form?.addEventListener(
            'formdata',
            (event) => {
                for (const { target, value, before } of this.shown.values()) {
                    if (
                        target.name &&
                        target.value === value &&
                        form.elements.namedItem(target.name) === target &&
                        event.formData.get(target.name) === value
                    )
                        event.formData.set(target.name, before)
                }
            },
            options,
        )
    }

    owns(item: Proposal) {
        const original = this.initial.get(item.field.key)
        return original?.target === item.target && original.owner === item.owner
    }

    update(text: string) {
        // Streaming Arabic sometimes splits the quantity label before a number.
        // Only compensate during preview, and only for a configured numeric label.
        if (this.fields.some((field) => field.type !== 'text' && field.aliases.ar.includes('الكمية')))
            text = text.replace(/(^|[\s،,])(و?)الكم\s+(?:هي|يا)(?=\s+\p{N})/gu, '$1$2الكمية')
        this.render(parseTranscript(text, this.fields).matches)
    }

    show(selected: Proposal[]) {
        this.render(
            selected
                .filter((item) => this.owns(item))
                .map((item) => ({ key: item.field.key, value: item.value })),
        )
    }

    private render(matches: { key: string; value: string }[]) {
        const next = new Map<string, Proposal>()
        for (const { key, value } of matches) {
            const original = this.initial.get(key)
            if (!original) continue
            const item = propose(this.host, original.field, value)
            if (item && this.owns(item)) next.set(key, item)
        }
        for (const [key, { target, before, value }] of this.shown) {
            if (target.value !== value) this.initial.delete(key)
            else if (next.has(key)) continue
            else target.value = before
            target.removeAttribute('data-vtf-preview')
            this.shown.delete(key)
        }
        for (const [key, { target, value }] of next) {
            const original = this.initial.get(key)
            if (!original || target.value !== (this.shown.get(key)?.value ?? original.before)) continue
            if (target === document.activeElement || target.validity.badInput) continue
            if (target.value !== value) target.value = value
            target.toggleAttribute('data-vtf-preview', true)
            this.shown.set(key, { ...original, value })
        }
    }

    dispose() {
        this.lifetime.abort()
        this.finalText = undefined
        this.show([])
        this.initial.clear()
    }
}
