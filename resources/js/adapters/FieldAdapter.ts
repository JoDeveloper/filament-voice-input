export type InsertMode = 'append' | 'prepend' | 'cursor' | 'replace' | 'replaceSelection' | 'newLine'

export interface FieldAdapter {
    readonly element: HTMLElement
    readonly value: string
    readonly hasSelection: boolean
    /** A non-mutating preview of the adapter's insertion semantics, when available. */
    preview?(text: string, mode: InsertMode): PreviewParts
    valid(): boolean
    insert(text: string, mode: InsertMode): () => void
}

export interface PreviewParts {
    before: string
    draft: string
    after: string
}

/**
 * Identity captured when a recording starts. The element reference is part of
 * the identity because a Livewire morph may replace an element with another
 * element that has the same value and attributes.
 */
export interface FieldIdentity {
    readonly element: HTMLElement
    readonly key: string
}

const IDENTITY_ATTRIBUTES =
    /^(?:id|name|wire:key|wire:id|data-state-path|data-voice-field-id|wire:model(?:\..*)?)$/u

function identityAttributes(element: Element, depth: number): string[] {
    return element
        .getAttributeNames()
        .filter((name) => IDENTITY_ATTRIBUTES.test(name))
        .sort()
        .map((name) => `${depth}:${name}=${element.getAttribute(name) ?? ''}`)
}

/** Return stable DOM metadata used to distinguish a re-bound Livewire field. */
export function fieldIdentityKey(element: HTMLElement): string {
    const values: string[] = []
    let current: Element | null = element
    let depth = 0
    while (current && depth < 8) {
        values.push(...identityAttributes(current, depth))
        current = current.parentElement
        depth += 1
    }
    return JSON.stringify(values)
}

export function captureFieldIdentity(element: HTMLElement): FieldIdentity {
    return { element, key: fieldIdentityKey(element) }
}

export function isSameFieldIdentity(element: HTMLElement, identity: FieldIdentity): boolean {
    return (
        element === identity.element &&
        element.isConnected !== false &&
        fieldIdentityKey(element) === identity.key
    )
}

const TEXT_INPUT_TYPES = new Set(['', 'text', 'search', 'email', 'url', 'tel'])
const SENSITIVE_TYPE = new Set([
    'password',
    'hidden',
    'file',
    'number',
    'date',
    'datetime-local',
    'month',
    'time',
    'week',
    'color',
])
const SENSITIVE_AUTOCOMPLETE =
    /(?:cc-|card|current-password|new-password|one-time-code|otp|pin|token|secret)/iu
const SENSITIVE_NAME =
    /(?:password|passwd|passcode|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|otp|one[_-]?time|verification[_-]?code|card[_-]?(?:number|cvc|cvv|expiry)|security[_-]?code)/iu

function isTextControl(element: HTMLElement): element is HTMLInputElement | HTMLTextAreaElement {
    if (element instanceof HTMLTextAreaElement) return true
    if (!(element instanceof HTMLInputElement)) return false
    return TEXT_INPUT_TYPES.has(element.type.toLowerCase())
}

function isPlainContentEditable(element: HTMLElement): boolean {
    return element.getAttribute('contenteditable') === 'plaintext-only' && !element.childElementCount
}

function attributeValue(element: HTMLElement, name: string): string {
    return (element.getAttribute(name) ?? '').trim()
}

export function isSensitiveField(element: HTMLElement): boolean {
    if (
        element.hidden ||
        element.matches(
            '[hidden], [aria-hidden="true"], [data-voice-sensitive], [data-sensitive], [data-voice-disabled], [aria-label*="password" i]',
        )
    )
        return true
    if (element.closest('[data-voice-sensitive], [data-sensitive]')) return true

    if (element instanceof HTMLInputElement) {
        const type = element.type.toLowerCase()
        if (SENSITIVE_TYPE.has(type)) return true
    }

    const values = [
        attributeValue(element, 'name'),
        attributeValue(element, 'id'),
        ...element
            .getAttributeNames()
            .filter((name) => name.startsWith('wire:model'))
            .map((name) => attributeValue(element, name)),
        attributeValue(element, 'autocomplete'),
        attributeValue(element, 'data-field-name'),
    ]

    return (
        SENSITIVE_AUTOCOMPLETE.test(attributeValue(element, 'autocomplete')) ||
        values.some(
            (value) =>
                SENSITIVE_NAME.test(value) ||
                /(?:^|[._-])(?:cvv|cvc|pin|pan|payment[_-]?card)(?:$|[._-])/iu.test(value),
        )
    )
}

export function isEligibleTextField(element: HTMLElement): boolean {
    if (element.hidden || element.getAttribute('aria-hidden') === 'true') return false
    if (isSensitiveField(element)) return false
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
        return !element.disabled && !element.readOnly && isTextControl(element)
    }
    return (
        isPlainContentEditable(element) &&
        !element.hasAttribute('disabled') &&
        attributeValue(element, 'aria-readonly') !== 'true'
    )
}

function controlValue(element: HTMLElement): string {
    if (isTextControl(element)) return element.value
    return element.textContent ?? ''
}

function dispatchInput(element: HTMLElement): void {
    // A bubbling input event is understood by Alpine and Livewire's standard
    // wire:model listeners. No network request is made by this adapter.
    element.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
    element.dispatchEvent(new Event('change', { bubbles: true, composed: true }))
}

function maxLength(element: HTMLElement): number | null {
    const raw = attributeValue(element, 'maxlength')
    if (!raw) return null
    const value = Number.parseInt(raw, 10)
    return Number.isFinite(value) && value >= 0 ? value : null
}

function separator(left: string, right: string, gap: string): string {
    return !left || !right || left.endsWith(gap) || left.endsWith('\n') ? '' : gap
}

function partsFor(
    existing: string,
    selection: { start: number; end: number },
    text: string,
    mode: InsertMode,
    singleLine: boolean,
): PreviewParts {
    const draft = singleLine ? text.replace(/[\r\n]+/gu, ' ') : text
    if (!draft) return { before: existing, draft, after: '' }
    if (mode === 'replace') return { before: '', draft, after: '' }
    if (mode === 'replaceSelection' || mode === 'cursor')
        return { before: existing.slice(0, selection.start), draft, after: existing.slice(selection.end) }
    if (mode === 'prepend') return { before: '', draft, after: separator(draft, existing, ' ') + existing }
    const gap = mode === 'newLine' && !singleLine ? '\n' : ' '
    return { before: existing + separator(existing, draft, gap), draft, after: '' }
}

function textSelection(element: HTMLInputElement | HTMLTextAreaElement): {
    start: number
    end: number
    direction: 'forward' | 'backward' | 'none'
} {
    return {
        start: element.selectionStart ?? element.value.length,
        end: element.selectionEnd ?? element.value.length,
        direction: element.selectionDirection ?? 'none',
    }
}

function setSelection(
    element: HTMLInputElement | HTMLTextAreaElement,
    start: number,
    end: number,
    direction: 'forward' | 'backward' | 'none' = 'none',
): void {
    try {
        element.setSelectionRange(start, end, direction)
    } catch {
        // Some input types expose selection methods but reject a range. They
        // are filtered above, so this is only a defensive browser fallback.
    }
}

function contentSelection(element: HTMLElement): { start: number; end: number } {
    const selection = element.ownerDocument?.defaultView?.getSelection?.()
    if (
        !selection ||
        selection.rangeCount === 0 ||
        !element.contains(selection.anchorNode) ||
        !element.contains(selection.focusNode)
    ) {
        const length = controlValue(element).length
        return { start: length, end: length }
    }

    const range = selection.getRangeAt(0)
    const beforeStart = range.cloneRange()
    beforeStart.selectNodeContents(element)
    beforeStart.setEnd(range.startContainer, range.startOffset)
    const beforeEnd = range.cloneRange()
    beforeEnd.selectNodeContents(element)
    beforeEnd.setEnd(range.endContainer, range.endOffset)
    return { start: beforeStart.toString().length, end: beforeEnd.toString().length }
}

function setContentSelection(element: HTMLElement, start: number, end: number): void {
    const document = element.ownerDocument
    const selection = document?.defaultView?.getSelection?.()
    if (!document || !selection) return

    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    let node: Node | null
    let offset = 0
    let startNode: Node | null = null
    let endNode: Node | null = null
    let startOffset = 0
    let endOffset = 0
    while ((node = walker.nextNode())) {
        const length = node.textContent?.length ?? 0
        if (!startNode && start <= offset + length) {
            startNode = node
            startOffset = Math.max(0, start - offset)
        }
        if (!endNode && end <= offset + length) {
            endNode = node
            endOffset = Math.max(0, end - offset)
            break
        }
        offset += length
    }
    if (!startNode || !endNode) {
        startNode = endNode = element.lastChild ?? element
        startOffset = endOffset =
            startNode.nodeType === Node.TEXT_NODE
                ? (startNode.textContent?.length ?? 0)
                : startNode.childNodes.length
    }
    const range = document.createRange()
    range.setStart(startNode, startOffset)
    range.setEnd(endNode, endOffset)
    selection.removeAllRanges()
    selection.addRange(range)
}

class DomFieldAdapter implements FieldAdapter {
    private readonly initialValue: string
    private readonly initialSelection: {
        start: number
        end: number
        direction?: 'forward' | 'backward' | 'none'
    }
    readonly identity: FieldIdentity

    constructor(readonly element: HTMLElement) {
        this.identity = captureFieldIdentity(element)
        this.initialValue = controlValue(element)
        this.initialSelection = isTextControl(element) ? textSelection(element) : contentSelection(element)
    }

    get value(): string {
        return controlValue(this.element)
    }

    get hasSelection(): boolean {
        const selection = this.initialSelection
        return selection.start !== selection.end
    }

    preview(text: string, mode: InsertMode): PreviewParts {
        return partsFor(
            this.initialValue,
            this.initialSelection,
            text,
            mode,
            this.element instanceof HTMLInputElement,
        )
    }

    valid(): boolean {
        return isSameFieldIdentity(this.element, this.identity) && isEligibleTextField(this.element)
    }

    insert(text: string, mode: InsertMode): () => void {
        if (!this.valid()) throw new Error('invalidField')
        if (!text) throw new Error('noSpeech')
        if (this.value !== this.initialValue) throw new Error('changed')

        const oldValue = this.initialValue
        const { before, draft, after } = this.preview(text, mode)
        const nextValue = before + draft + after
        const nextStart =
            mode === 'prepend' ? nextValue.length - oldValue.length : before.length + draft.length
        const limit = maxLength(this.element)
        if (limit !== null && nextValue.length > limit) throw new Error('tooLong')

        if (isTextControl(this.element)) {
            this.element.value = nextValue
            setSelection(this.element, nextStart, nextStart, this.initialSelection.direction)
        } else {
            this.element.textContent = nextValue
            setContentSelection(this.element, nextStart, nextStart)
        }
        dispatchInput(this.element)

        let undone = false
        return () => {
            if (undone || !this.valid() || this.value !== nextValue) return
            undone = true
            if (isTextControl(this.element)) {
                this.element.value = oldValue
                setSelection(
                    this.element,
                    this.initialSelection.start,
                    this.initialSelection.end,
                    this.initialSelection.direction,
                )
            } else {
                this.element.textContent = oldValue
                setContentSelection(this.element, this.initialSelection.start, this.initialSelection.end)
            }
            dispatchInput(this.element)
        }
    }
}

export function adapt(element: HTMLElement | null): FieldAdapter | null {
    if (!element || !isEligibleTextField(element)) return null
    return new DomFieldAdapter(element)
}

export default adapt
