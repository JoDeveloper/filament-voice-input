// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest'
import { propose, applyChanges } from '../../resources/js/voice-to-form/targets'
import type { VoiceField } from '../../resources/js/voice-to-form/parser'

const field = (key: string): VoiceField => ({
    key,
    path: 'data.' + key,
    id: 'data.' + key,
    label: key,
    aliases: { en: [key], ar: [] },
    units: [],
    type: key === 'name' ? 'text' : 'integer',
})

let host: HTMLElement
let name: HTMLInputElement
let qty: HTMLInputElement
beforeEach(() => {
    document.body.innerHTML = `<form wire:id="abc">
        <div id="pro"></div><input wire:model="data.name" id="data.name" value="Old" maxlength="20">
        <input wire:model.live="data.qty" id="data.qty" type="number" step="1" min="0" max="30">
    </form>`
    host = document.querySelector('#pro')!
    name = document.querySelector('input')!
    qty = document.querySelector('[type=number]')!
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([
        new DOMRect(),
    ] as unknown as DOMRectList)
})
it('does not write until confirmation, updates selected controls only, and emits native events', () => {
    const changed = vi.fn()
    qty.addEventListener('input', changed)
    qty.addEventListener('change', changed)
    const proposal = propose(host, field('qty'), '20')!
    expect(qty.value).toBe('')
    expect(applyChanges(host, [proposal])).toBe(true)
    expect(qty.value).toBe('20')
    expect(name.value).toBe('Old')
    expect(changed).toHaveBeenCalledTimes(2)
})
it.each(['edit', 'hide', 'readonly', 'rebind', 'replace', 'lost constraints', 'different owner'])(
    'refuses the entire selection if a target changed after review (%s)',
    (reason) => {
        const proposals = [propose(host, field('qty'), '20')!, propose(host, field('name'), 'New')!]
        if (reason === 'edit') name.value = 'manual edit'
        if (reason === 'hide') name.hidden = true
        if (reason === 'readonly') name.readOnly = true
        if (reason === 'rebind') name.setAttribute('wire:model', 'data.secret')
        if (reason === 'replace') name.replaceWith(name.cloneNode())
        if (reason === 'lost constraints') name.maxLength = 1
        if (reason === 'different owner') name.parentElement!.setAttribute('wire:id', 'def')
        expect(applyChanges(host, proposals)).toBe(false)
        expect(qty.value).toBe('')
        expect(name.value).not.toBe('New')
    },
)
it('fails closed on unavailable, ineligible, invalid, or ambiguous targets', () => {
    expect(propose(host, field('qty'), '31')).toBeNull()
    expect(propose(host, field('qty'), '1.5')).toBeNull()
    expect(propose(host, field('name'), 'a'.repeat(21))).toBeNull()
    expect(propose(host, field('missing'), 'x')).toBeNull()
    name.type = 'password'
    expect(propose(host, field('name'), 'test')).toBeNull()
    name.type = 'text'
    name.setAttribute('autocomplete', 'one-time-code')
    expect(propose(host, field('name'), 'test')).toBeNull()
    name.removeAttribute('autocomplete')
    name.toggleAttribute('data-voice-sensitive')
    expect(propose(host, field('name'), 'test')).toBeNull()
    name.toggleAttribute('data-voice-sensitive')
    name.after(name.cloneNode())
    expect(propose(host, field('name'), 'test')).toBeNull()
})
it('only resolves controls inside the same form and Livewire component', () => {
    const other = document.createElement('form')
    other.append(name)
    document.body.append(other)
    expect(propose(host, field('name'), 'New')).toBeNull()
    host.setAttribute('wire:id', 'nested')
    expect(propose(host, field('qty'), '1')).toBeNull()
})
