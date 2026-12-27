import { adapt, isSensitiveField } from './adapters/FieldAdapter'
import { matchesShortcut } from './BrowserCompatibility'
import { Dictation } from './Dictation'
import { emit, extensions } from './extensions'
import { ModelManager } from './models/ModelManager'
import { diagnostics } from './ui/Diagnostics'
import { el, icon, notify, errorCode } from './ui/elements'
import type { VoiceConfig, VoiceOptions } from './types'

const hostSelector = '[data-voice-input]'
const diagnosticSelector = '[data-voice-diagnostics]:not([data-voice-diagnostics="panel"])'
const controlSelector =
    'textarea,input:not([type="hidden"]),[contenteditable="true"],[contenteditable="plaintext-only"]'
function control(host: HTMLElement) {
    return host.hasAttribute('data-voice-direct') || host.matches(controlSelector)
        ? host
        : host.querySelector<HTMLElement>(controlSelector)
}

function boot(config: VoiceConfig) {
    const models = new ModelManager(config)
    const active = new Dictation(config, models)
    const lifetime = new AbortController()
    const { signal } = lifetime
    const panels = new Map<HTMLElement, AbortController>()
    const mounted = new Map<
        HTMLElement,
        { field: HTMLElement; button: HTMLButtonElement; raw: string; options: VoiceOptions }
    >()
    const preloaded = new Set<string>()

    function mount(host: HTMLElement) {
        const field = control(host)
        const raw = host.dataset.voiceInput
        const last = mounted.get(host)
        const blocked =
            !field ||
            !raw ||
            isSensitiveField(field) ||
            field.matches(':disabled,[readonly],[aria-readonly="true"]')
        if (last) {
            if (!blocked && last.raw === raw && last.field === field && last.button.isConnected) return
            last.button.remove()
            mounted.delete(host)
        }
        if (!field || !raw || blocked) return
        let options: VoiceOptions & { enabled?: boolean; adapter?: string }
        try {
            options = { ...config.defaults, ...JSON.parse(raw) }
        } catch {
            return
        }
        if (!options || options.enabled === false || (options.adapter && !extensions.fields.has(options.adapter)))
            return
        const wrapper = field.closest<HTMLElement>('.fi-input-wrp') || host
        const mic = el('button', 'mic')
        mic.type = 'button'
        mic.dataset.voiceTrigger = ''
        mic.title = options.tooltip || config.messages.start
        mic.setAttribute('aria-label', mic.title)
        mic.setAttribute('aria-haspopup', 'dialog')
        if (options.shortcut) mic.setAttribute('aria-keyshortcuts', options.shortcut)
        if (/^[a-z\d-]+$/.test(options.color)) {
            mic.style.setProperty('--fvi-icon', 'var(--' + options.color + '-600, var(--primary-600))')
            mic.style.setProperty('--fvi-icon-dark', 'var(--' + options.color + '-400, var(--primary-400))')
        }
        mic.append(icon(options.iconSvg))
        mic.addEventListener('mousedown', (e) => e.preventDefault())
        mic.addEventListener('click', (event) => {
            event.preventDefault()
            event.stopPropagation()
            if (isSensitiveField(field) || field.matches(':disabled,[readonly]')) return
            try {
                const adapter = options.adapter ? extensions.fields.get(options.adapter)?.(field) : adapt(field)
                if (!adapter?.valid()) throw new Error('invalidField')
                active.open(adapter, { ...options })
            } catch (error) {
                const code = errorCode(error, config.messages)
                emit(field, 'error', { code })
                notify(config.messages[code])
            }
        })
        if (wrapper === field) field.after(mic)
        else wrapper.append(mic)
        mounted.set(host, { field, button: mic, raw, options })
        emit(field, 'ready')
        if (options.preload && options.offline && !preloaded.has(options.language)) {
            preloaded.add(options.language)
            void models
                .load(options.language, { cache: true, signal })
                .catch(() => preloaded.delete(options.language))
        }
    }

    function scan() {
        for (const [node, binding] of mounted)
            if (!node.isConnected || !node.hasAttribute('data-voice-input')) {
                binding.button.remove()
                mounted.delete(node)
            }
        for (const node of document.querySelectorAll<HTMLElement>(hostSelector)) mount(node)
        for (const [node, controller] of panels)
            if (!node.isConnected) {
                controller.abort()
                panels.delete(node)
            }
        for (const panel of document.querySelectorAll<HTMLElement>(diagnosticSelector)) {
            if (panels.has(panel)) continue
            const controller = new AbortController()
            panels.set(panel, controller)
            diagnostics(
                panel,
                config,
                models,
                controller.signal,
                () => {
                    const first = Array.from(
                        document.querySelectorAll<HTMLButtonElement>('[data-voice-trigger]'),
                    ).find((b) => b.getClientRects().length)
                    first?.scrollIntoView({ block: 'center' })
                    first?.click()
                },
                () => active.reset(),
            )
        }
    }

    document.addEventListener(
        'keydown',
        (event) => {
            const host =
                event.target instanceof HTMLElement ? event.target.closest<HTMLElement>(hostSelector) : null
            const binding = host && mounted.get(host)
            if (binding?.options.shortcut && matchesShortcut(binding.options.shortcut, event)) {
                event.preventDefault()
                binding.button.click()
            }
        },
        { signal },
    )
    document.addEventListener(
        'visibilitychange',
        () => {
            if (document.hidden) active.interrupt()
        },
        { signal },
    )
    window.addEventListener(
        'pagehide',
        () => {
            void active
                .close()
                .then(() => active.reset())
                .catch(() => {})
        },
        { signal },
    )
    let scheduled = false
    const observer = new MutationObserver((changes) => {
        let dirty = false
        for (const change of changes) {
            if (
                change.target instanceof HTMLElement &&
                change.target.closest('.fvi-dialog,.fi-voice-diagnostics,.fvi-toast')
            )
                continue
            if (change.type === 'attributes' && change.target instanceof HTMLElement && mounted.has(change.target))
                mount(change.target)
            dirty = true
        }
        if (!dirty || scheduled) return
        scheduled = true
        queueMicrotask(() => {
            scheduled = false
            if (!signal.aborted) scan()
        })
    })
    observer.observe(document.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: [
            'data-voice-input',
            'disabled',
            'readonly',
            'type',
            'autocomplete',
            'aria-readonly',
            'data-voice-sensitive',
            'data-sensitive',
            'data-voice-disabled',
        ],
    })
    scan()
    return () => {
        lifetime.abort()
        observer.disconnect()
        panels.forEach((controller) => controller.abort())
        document.querySelectorAll('[data-voice-trigger],.fvi-toast').forEach((el) => el.remove())
        void active
            .close()
            .then(() => active.reset())
            .catch(() => {})
    }
}

declare global {
    interface Window {
        FilamentVoiceInput?: typeof extensions
    }
}
if (!window.FilamentVoiceInput) {
    window.FilamentVoiceInput = extensions
    let dispose: (() => void) | undefined
    const mount = () => {
        const data = document.querySelector<HTMLScriptElement>('script[data-voice-config]')?.textContent
        if (!data || dispose) return
        try {
            dispose = boot(JSON.parse(data))
        } catch {
            /* Leave the original controls usable. */
        }
    }
    document.addEventListener('livewire:navigating', () => {
        dispose?.()
        dispose = undefined
    })
    document.addEventListener('livewire:navigated', mount)
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true })
    else mount()
}
