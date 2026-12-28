// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { adapt } from '../../vendor/jodeveloper/filament-voice-input/resources/js/adapters/FieldAdapter'
import { LivePreview } from '../../resources/js/LivePreview'
import type { VoiceOptions } from '../../vendor/jodeveloper/filament-voice-input/types/types'

function options(settings: Partial<VoiceOptions> = {}) {
    return { language: 'ar', insertMode: 'cursor' as const, ...settings }
}

function nativeField(tag: 'input' | 'textarea', value: string): HTMLElement {
    const host = document.createElement('div')
    const field = document.createElement(tag)
    field.name = 'notes'
    field.value = value
    host.append(field)
    document.body.append(host)
    return field
}

function partial(): HTMLDivElement {
    const node = document.createElement('div')
    node.className = 'fvi-partial'
    document.body.append(node)
    return node
}

describe('LivePreview', () => {
    it('renders a cursor draft in an inert input mirror without changing the field', () => {
        const field = nativeField('input', 'قبل بعد') as HTMLInputElement
        field.setSelectionRange(4, 4)
        const adapter = adapt(field)
        const draft = partial()
        expect(adapter).not.toBeNull()
        const preview = new LivePreview(adapter!, options({ insertMode: 'cursor' }), draft).mount()
        preview.update('جديد')

        expect(field.value).toBe('قبل بعد')
        expect(preview.element.getAttribute('aria-hidden')).toBe('true')
        expect(preview.element.contains(draft)).toBe(true)
        expect(draft.textContent).toBe('جديد')
        expect(preview.element.querySelector('.fvi-preview-before')?.textContent).toBe('قبل ')
        expect(preview.element.querySelector('.fvi-preview-after')?.textContent).toBe('بعد')
        expect(field.classList.contains('fvi-preview-source')).toBe(true)

        preview.unmount()
        expect(field.value).toBe('قبل بعد')
        expect(draft.parentElement).toBe(document.body)
        expect(preview.element.isConnected).toBe(false)
        expect(field.classList.contains('fvi-preview-source')).toBe(false)
    })

    it('keeps the live words separate from existing textarea text for append and empty updates', () => {
        const field = nativeField('textarea', 'النص السابق') as HTMLTextAreaElement
        const adapter = adapt(field)
        const draft = partial()
        const preview = new LivePreview(
            adapter!,
            options({ insertMode: 'append', language: 'ar' }),
            draft,
        ).mount()

        preview.update('الكلمة الجديدة')
        expect(field.value).toBe('النص السابق')
        expect(draft.textContent).toBe('الكلمة الجديدة')
        expect(preview.element.querySelector('.fvi-preview-before')?.textContent).toBe('النص السابق ')
        preview.update('')
        expect(field.value).toBe('النص السابق')
        expect(draft.textContent).toBe('')
        preview.unmount()
    })

    it.each(['append', 'prepend', 'newLine', 'replace', 'cursor', 'replaceSelection'] as const)(
        'matches the eventual %s value including whitespace and selection boundaries',
        (insertMode) => {
            for (const tag of ['input', 'textarea'] as const) {
                const field = nativeField(tag, 'Hello there!' + (tag === 'input' ? ' ' : '\n')) as
                    HTMLInputElement | HTMLTextAreaElement
                const original = field.value
                field.setSelectionRange(1, 4)
                const adapter = adapt(field)!
                const preview = new LivePreview(adapter, options({ insertMode }), partial()).mount()
                expect(preview.element.textContent).toBe(original)
                const phrase = 'one\ntwo '
                preview.update(phrase)
                const shown = preview.element.textContent
                preview.unmount()
                preview.update('late result')
                expect(preview.element.isConnected).toBe(false)
                const undo = adapter.insert(phrase, insertMode)
                expect(field.value).toBe(shown)
                undo()
                expect(field.value).toBe(original)
            }
        },
    )

    it('supports prepend without putting the unchanged value in the partial node', () => {
        const field = nativeField('input', 'existing') as HTMLInputElement
        const adapter = adapt(field)
        const draft = partial()
        const preview = new LivePreview(
            adapter!,
            options({ insertMode: 'prepend', language: 'en' }),
            draft,
        ).mount()
        preview.update('new')
        expect(draft.textContent).toBe('new')
        expect(preview.element.querySelector('.fvi-preview-after')?.textContent).toBe(' existing')
        preview.unmount()
    })

    it('falls back to a standalone partial for a custom non-native field', () => {
        const field = document.createElement('div')
        const draft = partial()
        const adapter = {
            element: field,
            value: 'editor text',
            hasSelection: false,
            valid: () => true,
            insert: () => () => {},
        }
        const preview = new LivePreview(adapter, options(), draft).mount()
        preview.update('voice draft')
        expect(draft.textContent).toBe('voice draft')
        expect(preview.element.contains(draft)).toBe(false)
        preview.unmount()
        expect(draft.getAttribute('aria-hidden')).toBeNull()
    })
})
