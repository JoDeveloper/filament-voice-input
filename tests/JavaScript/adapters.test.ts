// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { adapt, isEligibleTextField, isSensitiveField } from '../../resources/js/adapters/FieldAdapter'

function input(attributes: Record<string, string> = {}, value = ''): HTMLInputElement {
    const element = document.createElement('input')
    Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value))
    element.value = value
    document.body.append(element)
    return element
}

describe('FieldAdapter', () => {
    it('inserts at the captured cursor and dispatches Livewire-compatible events', () => {
        const element = input({ name: 'notes' }, 'قبل بعد')
        element.setSelectionRange(4, 4)
        const events = vi.fn()
        element.addEventListener('input', events)
        const adapter = adapt(element)
        expect(adapter?.hasSelection).toBe(false)
        const undo = adapter?.insert('جديد', 'cursor')
        expect(element.value).toBe('قبل جديدبعد')
        expect(events).toHaveBeenCalledTimes(1)
        undo?.()
        expect(element.value).toBe('قبل بعد')
    })

    it('replaces a selected RTL range without discarding unrelated content', () => {
        const element = input({ name: 'notes' }, 'ألف باء جيم')
        element.setSelectionRange(4, 7, 'backward')
        const adapter = adapt(element)
        expect(adapter?.hasSelection).toBe(true)
        adapter?.insert('باء', 'replaceSelection')
        expect(element.value).toBe('ألف باء جيم')
    })

    it('supports append, prepend and new-line insertion', () => {
        const element = document.createElement('textarea')
        element.name = 'notes'
        element.value = 'قديم'
        document.body.append(element)
        expect(adapt(element)?.insert('ملحق', 'append')).toBeTypeOf('function')
        expect(element.value).toBe('قديم ملحق')
        const prepend = adapt(element)
        // A fresh adapter captures the current value after the previous voice action.
        prepend?.insert('مقدمة', 'prepend')
        expect(element.value).toBe('مقدمة قديم ملحق')
        const line = adapt(element)
        line?.insert('سطر', 'newLine')
        expect(element.value).toBe('مقدمة قديم ملحق\nسطر')
    })

    it('refuses a changed or overlong field and never overwrites it', () => {
        const element = input({ name: 'notes', maxlength: '6' }, 'قديم')
        const adapter = adapt(element)
        element.value = 'غيّر'
        expect(() => adapter?.insert('نص', 'replace')).toThrow('changed')
        const fresh = adapt(element)
        expect(() => fresh?.insert('نص طويل جداً', 'replace')).toThrow('tooLong')
        expect(element.value).toBe('غيّر')
    })

    it('excludes secrets, disabled, read-only and non-text controls', () => {
        const password = input({ name: 'password' })
        const token = input({ name: 'api_key' })
        const number = input({ name: 'amount', type: 'number' })
        const disabled = input({ name: 'notes', disabled: '' })
        const readonly = input({ name: 'notes', readonly: '' })
        expect(isSensitiveField(password)).toBe(true)
        expect(isSensitiveField(token)).toBe(true)
        expect(isEligibleTextField(number)).toBe(false)
        expect(adapt(password)).toBeNull()
        expect(adapt(token)).toBeNull()
        expect(adapt(disabled)).toBeNull()
        expect(adapt(readonly)).toBeNull()
    })

    it('only edits plain contenteditable fields and leaves rich HTML untouched', () => {
        const plain = document.createElement('div')
        plain.setAttribute('contenteditable', 'plaintext-only')
        plain.textContent = 'قديم'
        document.body.append(plain)
        const adapter = adapt(plain)
        adapter?.insert('جديد', 'append')
        expect(plain.textContent).toBe('قديم جديد')

        const rich = document.createElement('div')
        rich.setAttribute('contenteditable', 'true')
        rich.innerHTML = '<strong>قديم</strong>'
        document.body.append(rich)
        expect(adapt(rich)).toBeNull()
        expect(rich.innerHTML).toBe('<strong>قديم</strong>')
    })

    it('does not undo a voice insertion after the user edits the field', () => {
        const element = input({ name: 'notes' }, 'قديم')
        const undo = adapt(element)?.insert('جديد', 'append')
        element.value += ' يدوي'
        undo?.()
        expect(element.value).toBe('قديم جديد يدوي')
    })

    it('does not undo when Livewire changes field identity while preserving the value', () => {
        const element = input({ name: 'notes', 'wire:key': 'notes-a', 'wire:model.live': 'data.notes' }, 'قديم')
        const undo = adapt(element)?.insert('جديد', 'append')
        expect(element.value).toBe('قديم جديد')

        // A re-bound Livewire field can retain the same value. Metadata is the
        // identity boundary, so the previous voice action must not roll it back.
        element.setAttribute('wire:key', 'notes-b')
        undo?.()
        expect(element.value).toBe('قديم جديد')

        const replacement = element.cloneNode(true) as HTMLInputElement
        element.replaceWith(replacement)
        undo?.()
        expect(replacement.value).toBe('قديم جديد')
    })

    it('includes ancestor Livewire identity metadata in the undo guard', () => {
        const wrapper = document.createElement('div')
        wrapper.setAttribute('wire:key', 'notes-a')
        const element = document.createElement('input')
        element.name = 'notes'
        element.value = 'قديم'
        wrapper.append(element)
        document.body.append(wrapper)
        const undo = adapt(element)?.insert('جديد', 'append')
        wrapper.setAttribute('wire:key', 'notes-b')
        undo?.()
        expect(element.value).toBe('قديم جديد')
    })
})
