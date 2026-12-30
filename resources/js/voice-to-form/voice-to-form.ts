import { parseTranscript, type VoiceField } from './parser'
import { propose, applyChanges, type Proposal } from './targets'
import { LiveFields, liveForms } from './live-fields'

/** Preview locally, then apply fresh speech to untouched empty controls on Stop. */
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
        let live: LiveFields | undefined

        const end = () => {
            live?.dispose()
            live = undefined
            liveForms.delete(draft)
            this.removeAttribute('data-vtf-listening')
        }
        signal.addEventListener('abort', end, { once: true })
        for (const event of ['voice-input:model-loading', 'voice-input:cancelled', 'voice-input:error'])
            draft.addEventListener(event, end, { signal })
        draft.addEventListener(
            'voice-input:started',
            () => {
                end()
                reset()
                live = new LiveFields(this, fields, (key) => {
                    // A field cleared during review can once again equal its original
                    // value. Require a fresh opt-in before replacing that edit.
                    for (const [box, item] of choices) {
                        if (item.field.key !== key) continue
                        box.checked = false
                        select()
                    }
                })
                liveForms.set(draft, live)
                this.toggleAttribute('data-vtf-listening', true)
            },
            { signal },
        )
        draft.addEventListener(
            'voice-input:completed',
            () => {
                this.removeAttribute('data-vtf-listening')
            },
            { signal },
        )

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

        function selection() {
            return Array.from(choices)
                .filter(([box]) => box.checked)
                .map(([, item]) => item)
        }

        function select() {
            const selected = selection()
            apply.disabled = selected.length === 0
            live?.show(selected)
        }

        function suggest(item: Proposal, checked: boolean) {
            const row = document.createElement('label')
            const box = document.createElement('input')
            box.type = 'checkbox'
            box.checked = checked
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

        const preview = (automatic = false) => {
            reset()
            if (review.disabled || this.querySelector('.fvi-inline')) return
            // Build review choices against the original data, never our own partials.
            live?.show([])
            if (draft.value.length > 2000) {
                end()
                return reset(messages.long)
            }
            const parsed = parseTranscript(draft.value, fields)
            reviewed = draft.value
            const ready: Proposal[] = []
            for (const field of fields) {
                const match = parsed.matches.find((item) => item.key === field.key)
                const issue = parsed.issues.find((item) => item.key === field.key)
                if (!match && !issue) continue
                const item = match && !issue && propose(this, field, match.value)
                if (item) {
                    const empty = !item.before && !item.target.validity.badInput && (!live || live.owns(item))
                    if (automatic && empty) ready.push(item)
                    else suggest(item, empty)
                } else {
                    const warning = document.createElement('p')
                    warning.textContent = field.label + ' — ' + messages[issue?.reason ?? 'unavailable']
                    results.append(warning)
                }
            }
            if (automatic || !choices.size) end()
            if (ready.length) {
                if (!applyChanges(this, ready)) return reset(messages.stale)
                if (!results.childElementCount) {
                    draft.value = ''
                    return reset(messages.autoApplied)
                }
            }
            if (!results.childElementCount) return reset(messages.none)
            results.hidden = false
            apply.hidden = !choices.size
            review.hidden = !!choices.size
            status.textContent = [ready.length && messages.autoApplied, choices.size && messages.select]
                .filter(Boolean)
                .join(' ')
            select()
            results.querySelector('input')?.focus({ preventScroll: true })
        }

        results.addEventListener('change', select, { signal })
        draft.addEventListener(
            'input',
            () => {
                // Inserting speech fires input just before the inserted event.
                if (!this.querySelector('.fvi-inline')) end()
                reset()
            },
            { signal },
        )
        this.closest('form')?.addEventListener(
            'reset',
            () => {
                end()
                queueMicrotask(() => {
                    if (!signal.aborted) reset()
                })
            },
            { signal },
        )
        draft.addEventListener(
            'voice-input:inserted',
            () => {
                const recording = live
                liveForms.delete(draft)
                queueMicrotask(() => {
                    if (signal.aborted || recording !== live) return
                    preview(!!recording?.finalText && recording.finalText === draft.value && navigator.onLine)
                })
            },
            { signal },
        )
        clear.addEventListener(
            'click',
            () => {
                end()
                draft.value = ''
                reset()
                draft.focus()
            },
            { signal },
        )
        review.addEventListener('click', () => preview(), { signal })
        apply.addEventListener(
            'click',
            () => {
                if (this.querySelector('.fvi-inline')) return
                if (!navigator.onLine) {
                    status.textContent = messages.offline
                    return
                }
                const selected = selection()
                end()
                if (reviewed !== draft.value || !applyChanges(this, selected)) {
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
