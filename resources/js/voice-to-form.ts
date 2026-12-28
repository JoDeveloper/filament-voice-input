import './live-transcription'
import { parseTranscript, type VoiceField } from './parser'
import { propose, applyChanges, type Proposal } from './targets'

/** The draft and the review are unbound. Only approved values reach form controls. */
class VoiceToForm extends HTMLElement {
    private lifetime?: AbortController

    connectedCallback() {
        this.lifetime?.abort()
        this.lifetime = new AbortController()
        const { signal } = this.lifetime
        // Let the browser finish inserting children when Livewire navigates.
        queueMicrotask(() => {
            if (!signal.aborted && this.isConnected) this.mount(signal)
        })
    }

    disconnectedCallback() {
        this.lifetime?.abort()
    }

    private mount(signal: AbortSignal) {
        const fields: VoiceField[] = JSON.parse(this.dataset.fields!)
        const messages: Record<string, string> = JSON.parse(this.dataset.messages!)
        const draft = this.querySelector<HTMLTextAreaElement>('[data-vtf-draft]')!
        const status = this.querySelector<HTMLElement>('[data-vtf-status]')!
        const results = this.querySelector<HTMLElement>('[data-vtf-results]')!
        const clear = this.querySelector<HTMLButtonElement>('[data-vtf-clear]')!
        const review = this.querySelector<HTMLButtonElement>('[data-vtf-review]')!
        const apply = this.querySelector<HTMLButtonElement>('[data-vtf-apply]')!
        const choices = new Map<HTMLInputElement, Proposal>()
        let reviewed = ''

        function reset(message = '') {
            choices.clear()
            reviewed = ''
            results.replaceChildren()
            results.hidden = apply.hidden = true
            clear.hidden = !draft.value
            review.hidden = false
            review.disabled = !draft.value.trim()
            status.textContent = message
        }

        function select() {
            const selected = Array.from(choices)
                .filter(([box]) => box.checked)
                .map(([, item]) => item)
            apply.disabled = selected.length === 0
            return selected
        }

        function suggest(item: Proposal) {
            const row = document.createElement('label')
            const box = document.createElement('input')
            box.type = 'checkbox'
            box.checked = item.before === ''
            choices.set(box, item)
            const title = document.createElement('span')
            title.textContent = item.field.label
            const value = document.createElement('bdi')
            value.textContent = item.value
            row.append(box, title, value)
            if (item.before) {
                const hint = document.createElement('small')
                const old = document.createElement('bdi')
                old.textContent = item.before
                hint.append(messages.replace + ' ', old)
                row.append(hint)
            }
            results.append(row)
        }

        const preview = () => {
            reset()
            if (review.disabled || this.querySelector('.fvi-inline')) return
            if (draft.value.length > 2000) return reset(messages.long)
            const parsed = parseTranscript(draft.value, fields)
            reviewed = draft.value
            for (const field of fields) {
                const match = parsed.matches.find((item) => item.key === field.key)
                const issue = parsed.issues.find((item) => item.key === field.key)
                if (!match && !issue) continue
                const item = match && !issue && propose(this, field, match.value)
                if (item) {
                    suggest(item)
                } else {
                    const warning = document.createElement('p')
                    warning.textContent = field.label + ' — ' + messages[issue?.reason ?? 'unavailable']
                    results.append(warning)
                }
            }
            if (!results.childElementCount) return reset(messages.none)
            results.hidden = false
            apply.hidden = !choices.size
            review.hidden = !!choices.size
            status.textContent = choices.size ? messages.select : ''
            select()
            results.querySelector('input')?.focus({ preventScroll: true })
        }

        results.addEventListener('change', select, { signal })
        draft.addEventListener('input', () => reset(), { signal })
        draft.addEventListener(
            'voice-input:inserted',
            () =>
                queueMicrotask(() => {
                    if (!signal.aborted) preview()
                }),
            { signal },
        )
        clear.addEventListener(
            'click',
            () => {
                draft.value = ''
                reset()
                draft.focus()
            },
            { signal },
        )
        review.addEventListener('click', preview, { signal })
        apply.addEventListener(
            'click',
            () => {
                if (this.querySelector('.fvi-inline')) return
                if (!navigator.onLine) {
                    status.textContent = messages.offline
                    return
                }
                if (reviewed !== draft.value || !applyChanges(this, select())) {
                    reset(messages.stale)
                    review.focus()
                    return
                }
                draft.value = ''
                reset(messages.success)
                draft.focus()
            },
            { signal },
        )
        reset()
    }
}

if (!customElements.get('fvi-voice-to-form')) customElements.define('fvi-voice-to-form', VoiceToForm)
