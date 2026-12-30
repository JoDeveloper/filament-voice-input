import type { VoiceField } from './parser'

type Control = HTMLInputElement | HTMLTextAreaElement
export interface Proposal {
    field: VoiceField
    target: Control
    owner: string
    before: string
    value: string
}

function livewireOwner(node: Element | null): Element | null {
    while (node && !node.hasAttribute('wire:id')) node = node.parentElement
    return node
}

const sensitive =
    /password|passcode|passwd|secret|token|(?:api|access|private)[_-]?key|otp|one[_-]?time|verification[_-]?code|security[_-]?code|card[_-]?(?:number|cvc|cvv|expiry)|(?:^|[._-])(?:cvv|cvc|pin|pan|payment[_-]?card)(?:$|[._-])/i

function eligible(node: Control, field: VoiceField): boolean {
    if (
        node.matches(':disabled,[readonly],[aria-readonly="true"],[aria-label*="password" i]') ||
        node.closest(
            '[hidden],[inert],[aria-hidden="true"],[aria-disabled="true"],[data-voice-sensitive],[data-sensitive],[data-voice-disabled]',
        ) ||
        !node.getClientRects().length ||
        getComputedStyle(node).visibility !== 'visible'
    )
        return false

    if (node instanceof HTMLInputElement) {
        if (node.type !== 'text' && !(node.type === 'number' && field.type !== 'text')) return false
    } else if (field.type !== 'text') return false
    if (/cc-|card|password|one-time-code|otp|pin|token|secret/i.test(node.autocomplete)) return false
    if ([node.name, node.id, field.path, node.dataset.fieldName || ''].some((key) => sensitive.test(key)))
        return false

    const bindings = node.getAttributeNames().filter((name) => /^wire:model(?:\.|$)/.test(name))
    return bindings.length === 1 && node.getAttribute(bindings[0]) === field.path
}

function accepts(target: Control, value: string): boolean {
    if (
        !value.trim() ||
        (target.maxLength >= 0 && value.length > target.maxLength) ||
        (target.minLength > 0 && value.length < target.minLength)
    )
        return false
    // Test type, step, range and pattern without touching the real form.
    const probe = target.cloneNode(false) as Control
    probe.value = value
    return probe.value === value && probe.validity.valid
}

// Match configured Filament IDs and bindings literally. No transcript can supply a selector.
export function resolveTarget(host: HTMLElement, field: VoiceField) {
    const form = host.closest('form')
    const owner = livewireOwner(host)
    const scope = form ?? owner
    if (!scope || !host.isConnected) return null
    const controls = Array.from(scope.querySelectorAll<Control>('input[id],textarea[id]')).filter(
        (node) => node.id === field.id && node.form === form && livewireOwner(node) === owner,
    )
    if (controls.length !== 1) return null
    const [target] = controls
    if (!eligible(target, field)) return null
    return { field, target, owner: owner?.getAttribute('wire:id') ?? '', before: target.value }
}

export function propose(host: HTMLElement, field: VoiceField, value: string): Proposal | null {
    const item = resolveTarget(host, field)
    return item && accepts(item.target, value) ? { ...item, value } : null
}

export function applyChanges(host: HTMLElement, selected: Proposal[]): boolean {
    if (!selected.length || new Set(selected.map((item) => item.target)).size !== selected.length)
        return false
    // Recheck the complete selection before dispatching any possibly reactive event.
    for (const item of selected) {
        const current = propose(host, item.field, item.value)
        if (
            !current ||
            current.target !== item.target ||
            current.owner !== item.owner ||
            current.before !== item.before
        )
            return false
    }
    for (const { target, value } of selected) target.value = value
    for (const { target } of selected) {
        target.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
        target.dispatchEvent(new Event('change', { bubbles: true, composed: true }))
    }
    return true
}
