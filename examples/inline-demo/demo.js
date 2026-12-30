const uiLocale = document.documentElement.lang
const fields = document.querySelectorAll('[data-voice-input]')
const form = document.querySelector('#voice-to-form')
const draft = form.querySelector('[data-vtf-draft]')
const examples = form.querySelectorAll('.example p')
const sample = document.querySelector('#load-example')
const reset = document.querySelector('#reset-product')
const modes = document.querySelectorAll('.modes button')
const saved = document.querySelector('#saved')
const snapshot = document.querySelector('#snapshot')
const startFormRecording = document.querySelector('#start-form-recording')
const formRecordingStatus = document.querySelector('#form-recording-status')

function showAppliedFields() {
    // The draft clears only after a successful update. Wait for the new layout.
    requestAnimationFrame(() => {
        if (!draft.value && matchMedia('(max-width: 820px)').matches) {
            form.querySelector('.product').scrollIntoView({ block: 'nearest' })
        }
    })
}

draft.addEventListener('voice-input:inserted', showAppliedFields)
form.querySelector('[data-vtf-apply]').addEventListener('click', showAppliedFields)

startFormRecording.addEventListener('click', () => {
    form.querySelector('[data-voice-trigger]')?.click()
})

function useLanguage() {
    for (const field of fields) {
        const options = JSON.parse(field.dataset.voiceInput)
        // Both modes listen in Arabic and English together. Keep the page
        // locale as the initial preview language and as the field's text direction.
        options.language = uiLocale
        field.dataset.voiceInput = JSON.stringify(options)
        const input = field.querySelector('input, textarea')
        input.lang = uiLocale
        input.dir = 'auto'
    }
    for (const example of examples) example.hidden = example.dataset.exampleLocale !== uiLocale
    const targets = JSON.parse(form.querySelector('fvi-voice-to-form').dataset.fields)
    form.querySelectorAll('.vtf-hints bdi').forEach((hint, i) => {
        hint.textContent = targets[i].aliases[uiLocale][0]
    })
}

function showMode(id) {
    for (const button of modes) {
        const panel = document.getElementById(button.getAttribute('aria-controls'))
        panel.hidden = panel.id !== id
        button.setAttribute('aria-pressed', String(!panel.hidden))
    }
    const single = id === 'dictation'
    document.querySelector('#dictation-language-control').hidden = !single
    document.querySelector('[data-field-heading]').hidden = !single
    document.querySelector('[data-form-heading]').hidden = single
    document.querySelector('[data-locale-switch]').hash = single ? 'dictation' : ''
}

for (const button of modes) {
    button.addEventListener('click', () => {
        const id = button.getAttribute('aria-controls')
        showMode(id)
        history.replaceState(null, '', '#' + id)
    })
}
showMode(location.hash === '#dictation' ? 'dictation' : 'voice-to-form')
useLanguage()

sample.addEventListener('click', () => {
    draft.value = form.querySelector('.example p:not([hidden]) [data-phrase]').textContent
    draft.dispatchEvent(new Event('input', { bubbles: true }))
    draft.focus()
})
reset.addEventListener('click', () => {
    form.reset()
    draft.dispatchEvent(new Event('input', { bubbles: true }))
    snapshot.replaceChildren()
    snapshot.hidden = saved.hidden = true
})
form.addEventListener('submit', (event) => {
    event.preventDefault()
    snapshot.replaceChildren()
    for (const input of form.querySelectorAll('[data-voice-form-target]')) {
        const label = document.createElement('dt')
        label.textContent = input.labels[0].innerText.trim()
        const value = document.createElement('dd')
        value.dir = 'auto'
        value.textContent = input.value || '—'
        snapshot.append(label, value)
    }
    snapshot.hidden = saved.hidden = false
})

const main = document.querySelector('main')
let wasListening = false
function syncRecordingControls() {
    const busy = Boolean(main.querySelector('.fvi-inline'))
    const listening = form.querySelector('fvi-voice-to-form')?.hasAttribute('data-vtf-listening') ?? false
    const pending = Boolean(form.querySelector('[data-vtf-preview]'))
    form.toggleAttribute('data-vtf-listening', listening)
    form.querySelector('[type=submit]').disabled = busy || pending
    for (const control of [sample, reset, ...modes]) {
        control.disabled = busy
    }
    startFormRecording.disabled = !form.querySelector('[data-voice-trigger]:enabled')
    startFormRecording.hidden = busy
    formRecordingStatus.hidden = !listening
    startFormRecording.parentElement.hidden = busy && !listening
    if (listening && !wasListening && matchMedia('(max-width: 820px)').matches) {
        form.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
    wasListening = listening
}
syncRecordingControls()
new MutationObserver(syncRecordingControls).observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-vtf-listening', 'data-vtf-preview'] })

const video = document.querySelector('video')
const recording = document.querySelector('#recording')
recording.addEventListener('toggle', () => {
    if (!recording.open) video.pause()
})
for (const node of document.querySelectorAll('input, textarea')) {
    node.addEventListener('voice-input:model-loading', () => video.pause())
}
if (location.hash === '#recording') recording.open = true
