const language = document.querySelector('#language')
const fields = document.querySelectorAll('[data-voice-input]')

function useLanguage() {
    for (const field of fields) {
        const options = JSON.parse(field.dataset.voiceInput)
        options.language = language.value
        options.languages = [language.value]
        field.dataset.voiceInput = JSON.stringify(options)
        const input = field.querySelector('input, textarea')
        const english = language.value === 'en'
        input.lang = english ? 'en' : 'ar'
        input.dir = english ? 'ltr' : 'rtl'
        input.placeholder =
            input.id === 'title'
                ? english
                    ? 'Schedule a farm visit'
                    : 'تحديد موعد لزيارة المزرعة'
                : english
                  ? 'What should the team check?'
                  : 'ما الذي ينبغي على الفريق التحقق منه؟'
    }
}

useLanguage()
language.addEventListener('change', useLanguage)
const main = document.querySelector('main')
new MutationObserver(() => {
    language.disabled = Boolean(main.querySelector('.fvi-inline'))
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
