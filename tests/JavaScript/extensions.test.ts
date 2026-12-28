// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { adapt } from '../../resources/js/adapters/FieldAdapter'
import { emit, extensions } from '../../resources/js/extensions'

afterEach(() => {
    document.body.replaceChildren()
    extensions.processors.clear()
    extensions.strategies.clear()
    extensions.errors.clear()
    for (const name of [...extensions.fields.keys()])
        if (name !== 'tiptap' && name !== 'codemirror') extensions.fields.delete(name)
    for (const name of [...extensions.engines.keys()]) if (name !== 'tinyasr') extensions.engines.delete(name)
    vi.restoreAllMocks()
})

describe('public extension registry', () => {
    it('emits non-bubbling, non-composed events with the supplied detail', () => {
        const field = document.createElement('input')
        const parent = document.createElement('div')
        parent.append(field)
        document.body.append(parent)
        const received: CustomEvent[] = []
        const bubbled = vi.fn()
        field.addEventListener('voice-input:completed', (event) => received.push(event as CustomEvent))
        parent.addEventListener('voice-input:completed', bubbled)

        emit(field, 'completed', { length: 7 })

        expect(received).toHaveLength(1)
        expect(received[0].detail).toEqual({ length: 7 })
        expect(received[0].bubbles).toBe(false)
        expect(received[0].composed).toBe(false)
        expect(bubbled).not.toHaveBeenCalled()
    })

    it('attaches eligible fields and detaches only its own registration', () => {
        const field = document.createElement('input')
        field.type = 'search'
        document.body.append(field)

        const detach = extensions.attach(field, { language: 'ar', reviewBeforeInsert: true })
        const raw = field.dataset.voiceInput
        expect(field.hasAttribute('data-voice-direct')).toBe(true)
        expect(JSON.parse(raw!)).toMatchObject({ language: 'ar', reviewBeforeInsert: true })

        field.dataset.voiceInput = JSON.stringify({ language: 'en' })
        detach()
        expect(field.dataset.voiceInput).toBe(JSON.stringify({ language: 'en' }))
        expect(field.hasAttribute('data-voice-direct')).toBe(true)

        delete field.dataset.voiceInput
        const replacementDetach = extensions.attach(field, { language: 'ar' })
        detach()
        expect(field.dataset.voiceInput).toContain('"language":"ar"')
        replacementDetach()
        expect(field.hasAttribute('data-voice-direct')).toBe(false)
    })

    it('rejects sensitive fields and hosts already owned by a rendered binding', () => {
        const secret = document.createElement('input')
        secret.name = 'payment.card_number'
        document.body.append(secret)
        expect(() => extensions.attach(secret)).toThrow('invalidField')

        const host = document.createElement('div')
        host.dataset.voiceInput = '{}'
        const child = document.createElement('input')
        host.append(child)
        document.body.append(host)
        expect(() => extensions.attach(child)).toThrow('invalidField')
    })

    it('uses a registered field factory for explicit adapter attachment', () => {
        const field = document.createElement('textarea')
        document.body.append(field)
        const valid = vi.fn(() => true)
        extensions.fields.set('unit-field', (element) => {
            const adapter = adapt(element)
            if (!adapter) return null
            return { ...adapter, valid }
        })

        const detach = extensions.attach(field, { adapter: 'unit-field' })

        expect(valid).toHaveBeenCalledOnce()
        expect(field.dataset.voiceInput).toContain('unit-field')
        detach()
        expect(field.hasAttribute('data-voice-input')).toBe(false)
    })

    it('keeps extension maps mutable for reviewed engine, processor, strategy and error registrations', () => {
        const engine = { initialize: vi.fn(), loadModel: vi.fn(), start: vi.fn(), acceptAudio: vi.fn(), stop: vi.fn(), cancel: vi.fn(), dispose: vi.fn(), workletUrl: '' }
        const processor = (text: string) => text + ' processed'
        const strategy = vi.fn(() => vi.fn())
        const error = vi.fn()

        extensions.engines.set('unit-engine', () => engine)
        extensions.processors.add(processor)
        extensions.strategies.set('cursor', strategy)
        extensions.errors.add(error)

        expect(extensions.engines.get('unit-engine')?.({} as never)).toBe(engine)
        expect([...extensions.processors]).toContain(processor)
        expect(extensions.strategies.get('cursor')).toBe(strategy)
        expect([...extensions.errors]).toContain(error)

        extensions.engines.delete('unit-engine')
        extensions.processors.delete(processor)
        extensions.strategies.delete('cursor')
        extensions.errors.delete(error)
        expect(extensions.engines.has('unit-engine')).toBe(false)
        expect(extensions.processors.has(processor)).toBe(false)
        expect(extensions.strategies.has('cursor')).toBe(false)
        expect(extensions.errors.has(error)).toBe(false)
    })
})
