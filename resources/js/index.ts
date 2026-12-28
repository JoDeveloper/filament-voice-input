import { adapt, isSensitiveField } from './adapters/FieldAdapter'
import { matchesShortcut } from './BrowserCompatibility'
import { Dictation } from './Dictation'
import { defaultEngine, emit, extensions } from './extensions'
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
        if (
            !options ||
            options.enabled === false ||
            (options.adapter && !extensions.fields.has(options.adapter))
        )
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
                const adapter = options.adapter
                    ? extensions.fields.get(options.adapter)?.(field)
                    : adapt(field)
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
            const prepare =
                !options.privacyMode &&
                options.idleTimeout > 0 &&
                extensions.engines.get(options.engine) === defaultEngine
                    ? active.preload(options, signal)
                    : models.load(options.language, { cache: true, signal })
            void prepare.catch(() => preloaded.delete(options.language))
        }
    }

    function mountPanel(panel: HTMLElement) {
        if (!panel.isConnected || !panel.matches(diagnosticSelector) || panels.has(panel)) return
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

    function cleanup() {
        for (const [node, binding] of mounted)
            if (!node.isConnected || !node.hasAttribute('data-voice-input')) {
                binding.button.remove()
                mounted.delete(node)
            }
        for (const [node, controller] of panels) {
            if (!node.isConnected || !node.matches(diagnosticSelector)) {
                controller.abort()
                if (node.isConnected)
                    Array.from(node.children)
                        .find((child) => child.classList.contains('fi-voice-diagnostics'))
                        ?.remove()
                panels.delete(node)
            }
        }
    }

    function scan() {
        cleanup()
        for (const node of document.querySelectorAll<HTMLElement>(hostSelector)) mount(node)
        for (const panel of document.querySelectorAll<HTMLElement>(diagnosticSelector)) mountPanel(panel)
    }

    function scanCandidates(hosts: Set<HTMLElement>, diagnosticPanels: Set<HTMLElement>) {
        cleanup()
        for (const host of hosts) if (host.isConnected) mount(host)
        for (const panel of diagnosticPanels) mountPanel(panel)
    }

    function closestHost(node: Node): HTMLElement | undefined {
        const element = node instanceof HTMLElement ? node : node.parentElement
        if (!element) return undefined
        return element.matches(hostSelector)
            ? element
            : (element.closest<HTMLElement>(hostSelector) ?? undefined)
    }

    function addClosestHost(root: Node, hosts: Set<HTMLElement>) {
        const element = root instanceof HTMLElement ? root : root.parentElement
        if (!element) return
        const host = closestHost(element)
        if (host) hosts.add(host)
    }

    function addHostsInSubtree(root: Node, hosts: Set<HTMLElement>) {
        const element = root instanceof HTMLElement ? root : root.parentElement
        if (!element) return
        if (element.matches(hostSelector)) hosts.add(element)
        if ('querySelectorAll' in element)
            element.querySelectorAll<HTMLElement>(hostSelector).forEach((node) => hosts.add(node))
    }

    function addClosestDiagnosticPanel(root: Node, diagnosticPanels: Set<HTMLElement>) {
        const element = root instanceof HTMLElement ? root : root.parentElement
        if (!element) return
        if (element.matches(diagnosticSelector)) diagnosticPanels.add(element)
    }

    function addDiagnosticPanelsInSubtree(root: Node, diagnosticPanels: Set<HTMLElement>) {
        const element = root instanceof HTMLElement ? root : root.parentElement
        if (!element) return
        if (element.matches(diagnosticSelector)) diagnosticPanels.add(element)
        if ('querySelectorAll' in element)
            element
                .querySelectorAll<HTMLElement>(diagnosticSelector)
                .forEach((node) => diagnosticPanels.add(node))
    }

    function isOwnedMutation(node: Node): boolean {
        const element = node instanceof HTMLElement ? node : node.parentElement
        return !!element?.closest('.fvi-dialog,.fi-voice-diagnostics,.fvi-toast,[data-voice-trigger]')
    }

    const pendingHosts = new Set<HTMLElement>()
    const pendingDiagnosticPanels = new Set<HTMLElement>()

    function scheduleCandidates() {
        if (scheduled) return
        scheduled = true
        queueMicrotask(() => {
            scheduled = false
            if (!signal.aborted) scanCandidates(pendingHosts, pendingDiagnosticPanels)
            pendingHosts.clear()
            pendingDiagnosticPanels.clear()
        })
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
            if (isOwnedMutation(change.target)) continue
            dirty = true
            addClosestHost(change.target, pendingHosts)
            addClosestDiagnosticPanel(change.target, pendingDiagnosticPanels)
            if (change.type !== 'childList') continue
            for (const node of change.addedNodes) {
                if (isOwnedMutation(node)) continue
                addHostsInSubtree(node, pendingHosts)
                addDiagnosticPanelsInSubtree(node, pendingDiagnosticPanels)
            }
        }
        if (dirty) scheduleCandidates()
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
            'data-voice-diagnostics',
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
    if (document.readyState === 'loading')
        document.addEventListener('DOMContentLoaded', mount, { once: true })
    else mount()
}
