const language = document.querySelector('#language')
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

form.querySelector('[data-vtf-apply]').addEventListener('click', () => {
    // The component clears the draft after a successful apply. On phones
    // the updated product fields are below the draft and the example.
    queueMicrotask(() => {
        if (!draft.value && matchMedia('(max-width: 820px)').matches) {
            form.querySelector('.product').scrollIntoView({ block: 'nearest' })
        }
    })
})

function useLanguage() {
    for (const field of fields) {
        const options = JSON.parse(field.dataset.voiceInput)
        const isVoiceToForm = Boolean(field.closest('#voice-to-form'))
        options.language = isVoiceToForm ? uiLocale : language.value
        // Voice to Form can hear either language in one recording. Keep the
        // selected language as its primary locale for preview and review UI.
        options.languages = isVoiceToForm ? ['ar', 'en'] : [language.value]
        field.dataset.voiceInput = JSON.stringify(options)
        const input = field.querySelector('input, textarea')
        const fieldLanguage = isVoiceToForm ? uiLocale : language.value
        input.lang = fieldLanguage
        input.dir = isVoiceToForm ? 'auto' : fieldLanguage === 'en' ? 'ltr' : 'rtl'
        if (input === draft) continue
        const english = fieldLanguage === 'en'
        input.placeholder =
            input.id === 'title'
                ? english
                    ? 'Schedule a farm visit'
                    : 'تحديد موعد لزيارة المزرعة'
                : english
                  ? 'What should the team check?'
                  : 'ما الذي ينبغي على الفريق التحقق منه؟'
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
    document.querySelector('#dictation-language-control').hidden = id !== 'dictation'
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
language.addEventListener('change', useLanguage)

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
        label.textContent = input.labels[0].textContent.trim()
        const value = document.createElement('dd')
        value.dir = 'auto'
        value.textContent = input.value || '—'
        snapshot.append(label, value)
    }
    snapshot.hidden = saved.hidden = false
})

const main = document.querySelector('main')
new MutationObserver(() => {
    const busy = Boolean(main.querySelector('.fvi-inline'))
    for (const control of [language, sample, reset, ...modes, form.querySelector('[type=submit]')]) {
        control.disabled = busy
    }
}).observe(main, { childList: true, subtree: true })

const video = document.querySelector('video')
const recording = document.querySelector('#recording')
recording.addEventListener('toggle', () => {
    if (!recording.open) video.pause()
})
for (const node of document.querySelectorAll('input, textarea')) {
    node.addEventListener('voice-input:model-loading', () => video.pause())
}
if (location.hash === '#recording') recording.open = true
