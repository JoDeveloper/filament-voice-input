// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { LiveFields, liveForms } from '../../resources/js/voice-to-form/live-fields'
import { propose } from '../../resources/js/voice-to-form/targets'
import type { VoiceField } from '../../resources/js/voice-to-form/parser'
import '../../resources/js/voice-to-form/voice-to-form'

function field(key: string, type: VoiceField['type'], label: string): VoiceField {
    return {
        key,
        type,
        label: key,
        aliases: { en: [key], ar: [label] },
        path: 'data.' + key,
        id: key,
        units: [],
    }
}
const fields = [
    field('name', 'text', 'المنتج'),
    field('price', 'decimal', 'السعر'),
    field('quantity', 'integer', 'الكمية'),
]
let host: HTMLElement
let draft: HTMLTextAreaElement
let form: HTMLFormElement
let name: HTMLInputElement
let price: HTMLInputElement
let quantity: HTMLInputElement

beforeEach(async () => {
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([
        new DOMRect(),
    ] as unknown as DOMRectList)
    document.body.innerHTML = `<form wire:id="abc">
        <fvi-voice-to-form data-fields='${JSON.stringify(fields)}' data-messages='{}'>
            <textarea data-vtf-draft></textarea>
            <p data-vtf-status></p><div data-vtf-results></div>
            <button type="button" data-vtf-clear></button><button type="button" data-vtf-review></button><button type="button" data-vtf-apply></button>
        </fvi-voice-to-form>
        <input id="name" wire:model="data.name" maxlength="20">
        <input id="price" name="price" wire:model.live="data.price" type="number" min="0" step=".01">
        <input id="quantity" wire:model="data.quantity" type="number" min="0" max="100">
    </form>`
    form = document.querySelector('form')!
    host = document.querySelector('fvi-voice-to-form')!
    draft = document.querySelector('textarea')!
    name = document.querySelector('#name')!
    price = document.querySelector('#price')!
    quantity = document.querySelector('#quantity')!
    await Promise.resolve()
})
afterEach(() => {
    document.body.replaceChildren()
    vi.restoreAllMocks()
})

function start() {
    draft.dispatchEvent(new Event('voice-input:started'))
    return liveForms.get(draft)!
}

it('projects the latest valid fields and retracts duplicate, invalid or missing matches without form events', () => {
    const edits = vi.fn()
    form.addEventListener('input', edits)
    form.addEventListener('change', edits)
    const live = start()
    live.update('المنتج Blue')
    expect(name.value).toBe('Blue')
    live.update('المنتج Blue Rose السعر ٢٠ والكم هي ٣')
    expect([name.value, price.value, quantity.value]).toEqual(['Blue Rose', '20', '3'])
    live.update('المنتج Blue Rose price 12.50 quantity four')
    expect([name.value, price.value, quantity.value]).toEqual(['Blue Rose', '12.50', '4'])
    live.update('name Pen price 12 price 13 quantity 150')
    expect([name.value, price.value, quantity.value]).toEqual(['Pen', '', ''])
    live.update('')
    expect(name.value).toBe('')
    expect(form.querySelector('[data-vtf-preview]')).toBeNull()
    expect(edits).not.toHaveBeenCalled()
})

it.each(['cancelled', 'error', 'model-loading', 'disconnect', 'reset'])(
    'removes pending values on %s but preserves existing and edited data',
    (event) => {
        name.value = 'Original'
        const live = start()
        live.update('name Rose price 20 quantity 4')
        price.value = '19'
        price.dispatchEvent(new Event('input', { bubbles: true }))
        live.update('name Tulip price 12 quantity 3')
        expect([name.value, price.value, quantity.value]).toEqual(['Original', '19', '3'])
        if (event === 'disconnect') host.remove()
        else if (event === 'reset') form.dispatchEvent(new Event('reset'))
        else draft.dispatchEvent(new Event('voice-input:' + event))
        expect([name.value, price.value, quantity.value]).toEqual(['Original', '19', ''])
        expect(liveForms.has(draft)).toBe(false)
        expect(host.hasAttribute('data-vtf-listening')).toBe(false)
        expect(form.querySelector('[data-vtf-preview]')).toBeNull()
        live.update('quantity 5')
        expect(quantity.value).toBe('')
    },
)

it('keeps cleared fields unchecked during recording and review, even if their original value was blank', async () => {
    const text = 'name Rose price 12 quantity 3'
    const live = start()
    live.update(text)
    price.value = ''
    price.dispatchEvent(new Event('input', { bubbles: true }))
    live.update(text)
    draft.value = text
    draft.dispatchEvent(new Event('voice-input:completed'))
    draft.dispatchEvent(new Event('voice-input:inserted'))
    await Promise.resolve()
    const choices = host.querySelectorAll<HTMLInputElement>('[data-vtf-results] input')
    expect(Array.from(choices, (box) => box.checked)).toEqual([true, false, true])
    expect(price.value).toBe('')
    quantity.value = ''
    quantity.dispatchEvent(new Event('input', { bubbles: true }))
    expect(choices[2].checked).toBe(false)
    host.querySelector<HTMLButtonElement>('[data-vtf-apply]')!.click()
    expect([name.value, price.value, quantity.value]).toEqual(['Rose', '', ''])
    expect(draft.value).toBe('')
})

it('rechecks eligibility, binding, manual edits and target identity before projecting another reading or a review choice', () => {
    const live = start()
    const selection = [propose(host, fields[0], 'Another')!, propose(host, fields[1], '15')!]
    live.update('name Pink price 12 quantity 2')
    name.setAttribute('data-sensitive', '')
    price.setAttribute('wire:model.live', 'data.other')
    quantity.value = '8'
    live.show(selection)
    expect([name.value, price.value, quantity.value]).toEqual(['', '', '8'])
    const replacement = document.createElement('input')
    replacement.id = 'quantity'
    replacement.setAttribute('wire:model', 'data.quantity')
    quantity.replaceWith(replacement)
    live.update('quantity 9')
    expect(replacement.value).toBe('')
})

it('blocks submit while previewing, scrubs native snapshots and skips ambiguous names', () => {
    const live = start()
    live.update('price 20')
    const values = new FormData(form)
    const event = Object.assign(new Event('formdata'), { formData: values })
    form.dispatchEvent(event)
    expect(values.get('price')).toBe('')
    expect(price.value).toBe('20')
    expect(form.dispatchEvent(new Event('submit', { cancelable: true }))).toBe(false)
    live.dispose()
    expect(form.dispatchEvent(new Event('submit', { cancelable: true }))).toBe(true)
    const duplicate = document.createElement('input')
    duplicate.name = 'price'
    form.append(duplicate)
    const other = new LiveFields(host, fields)
    other.update('price 32')
    expect(price.value).toBe('')
    other.dispose()
})

async function finish(live: LiveFields, text: string) {
    draft.dispatchEvent(new Event('voice-input:completed'))
    draft.value = text
    live.finalText = text
    draft.dispatchEvent(new Event('voice-input:inserted'))
    await Promise.resolve()
}

it('uses only the final reading on Stop, dispatches one event pair per match and never submits', async () => {
    const live = start()
    const events: string[] = []
    for (const event of ['input', 'change', 'submit'])
        form.addEventListener(event, (e) => events.push((e.target as HTMLElement).id + ':' + event))
    live.update('المنتج Blue السعر ٢٠ والكمية ٢')
    await finish(live, 'المنتج Blue Rose السعر ٢٥ والكمية ٣')
    expect([name.value, price.value, quantity.value]).toEqual(['Blue Rose', '25', '3'])
    expect(events).toEqual(['name:input', 'name:change', 'price:input', 'price:change', 'quantity:input', 'quantity:change'])
    expect(draft.value).toBe('')
    expect(host.querySelector('[data-vtf-results]')?.childElementCount).toBe(0)
    expect(host.querySelector('[data-vtf-apply]')?.hasAttribute('hidden')).toBe(true)
    expect(form.querySelector('[data-vtf-preview]')).toBeNull()
    expect(liveForms.has(draft)).toBe(false)
})

it.each(['12', '12.50'])('keeps the final English price %s separate from quantity on Stop', async (amount) => {
    const live = start()
    live.update('Name rose, price 12, quantity 3')
    expect(price.value).toBe('12')
    // Recognition may revise or briefly omit an entire phrase before the final reading.
    live.update('Name Rose, quantity 3')
    await finish(live, `Name Rose, price ${amount}, quantity 3.`)
    expect([name.value, price.value, quantity.value]).toEqual(['Rose', amount, '3'])
    expect(form.querySelector('[data-vtf-preview]')).toBeNull()
    expect(draft.value).toBe('')
})

it('applies only safe fields, leaving replacements and manual clears unchecked', async () => {
    name.value = 'Keep me'
    const live = start()
    live.update('name Rose price 20 quantity 2')
    price.value = ''
    price.dispatchEvent(new Event('input', { bubbles: true }))
    await finish(live, 'name Rose price 25 quantity 4')
    expect([name.value, price.value, quantity.value]).toEqual(['Keep me', '', '4'])
    const boxes = host.querySelectorAll<HTMLInputElement>('[data-vtf-results] input')
    expect(Array.from(boxes, (box) => box.checked)).toEqual([false, false])
    expect(host.querySelector<HTMLButtonElement>('[data-vtf-apply]')!.disabled).toBe(true)
    boxes[0].click()
    host.querySelector<HTMLButtonElement>('[data-vtf-apply]')!.click()
    expect([name.value, price.value, quantity.value]).toEqual(['Rose', '', '4'])
})

it('removes obsolete previews and surfaces duplicate or invalid matches without committing them', async () => {
    const live = start()
    live.update('name Rose price 20 quantity 2')
    await finish(live, 'name Pen price 20 price 30 quantity 150')
    expect([name.value, price.value, quantity.value]).toEqual(['Pen', '', ''])
    expect(host.querySelectorAll('[data-vtf-results] p')).toHaveLength(2)
    expect(draft.value).toContain('price 30')
    expect(form.querySelector('[data-vtf-preview]')).toBeNull()
})

it.each(['offline', 'reset', 'replaced', 'draft edited', 'cancelled'])(
    'never dispatches updates when the recording changes before commit (%s)',
    async (reason) => {
        const edited = vi.fn()
        form.addEventListener('input', edited)
        const live = start()
        live.update('price 20')
        const done = finish(live, 'price 25')
        if (reason === 'offline') vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
        if (reason === 'reset') form.reset()
        if (reason === 'replaced') price.replaceWith(price.cloneNode())
        if (reason === 'draft edited') draft.value = 'price 999'
        if (reason === 'cancelled') draft.dispatchEvent(new Event('voice-input:cancelled'))
        await done
        expect(edited).not.toHaveBeenCalled()
        if (reason === 'offline' || reason === 'draft edited') {
            expect(draft.value).not.toBe('')
            expect(host.querySelector('[data-vtf-apply]')?.hasAttribute('hidden')).toBe(false)
        } else {
            expect(host.querySelector('[data-vtf-apply]:not([disabled]):not([hidden])')).toBeNull()
        }
    },
)

it.each([
    ['Blue Rose', 'Blue Rose 20 3', 'Blue Rose 25 4'],
    ['ورد', 'ورد عشرين ثلاثة', 'ورد خمسة وعشرين أربعة'],
])('previews %s and applies the final values on Stop without spoken labels', async (product, partial, final) => {
    const live = start()
    live.update(partial)
    expect([name.value, price.value, quantity.value]).toEqual([product, '20', '3'])
    await finish(live, final)
    expect([name.value, price.value, quantity.value]).toEqual([product, '25', '4'])
    expect(draft.value).toBe('')
    expect(host.querySelector('[data-vtf-apply]')?.hasAttribute('hidden')).toBe(true)
    expect(form.querySelector('[data-vtf-preview]')).toBeNull()
})

it('clears provisional product values when the final number phrase is ambiguous', async () => {
    const live = start()
    live.update('Rose twelve three')
    expect([name.value, price.value, quantity.value]).toEqual(['Rose', '12', '3'])
    await finish(live, 'Rose twenty three')
    expect([name.value, price.value, quantity.value]).toEqual(['', '', ''])
    expect(form.querySelector('[data-vtf-preview]')).toBeNull()
    expect(host.querySelector('[data-vtf-results]')?.childElementCount).toBe(0)
    expect(draft.value).toBe('Rose twenty three')
})
