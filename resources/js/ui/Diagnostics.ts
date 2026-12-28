import { errorCode } from './elements'
import { BrowserCompatibility } from '../BrowserCompatibility'
import type { VoiceConfig, Model } from '../types'

type ModelCheck = {
    status: 'ready' | 'missing' | 'corrupted' | 'outdated' | 'unsupported'
    bytes: number
    version?: string
}

/**
 * The part of ModelManager used by the diagnostics screen. Keeping this
 * structural makes the screen usable with an application supplied manager
 * while retaining strict checks for the package manager implementation.
 */
export interface ModelManager {
    check(language: string): Promise<ModelCheck>
    resolve(language: string): { id: string; language: string; model: Model }
    load(
        language: string,
        options: {
            cache: boolean
            signal: AbortSignal
            onProgress: (loaded: number, total: number) => void
            force?: boolean
        },
    ): Promise<Record<string, ArrayBuffer>>
    remove(language: string): Promise<void>
    clear(language?: string): Promise<void>
}

type BrowserStatus = {
    supported: boolean
    secure: boolean
    wasm: boolean
    worklet: boolean
    microphone: boolean
}

type DiagnosticState = {
    status: HTMLElement
    modelStatus: HTMLElement
    modelVersion: HTMLElement
    modelSize: HTMLElement
    cache: HTMLElement
    offline: HTMLElement
    microphone: HTMLElement
    browser: HTMLElement
    network: HTMLElement
    storage: HTMLElement
    progress: HTMLProgressElement
    progressLabel: HTMLElement
    actions: HTMLButtonElement[]
    mounted: boolean
}

type Cleanup = () => void

type ModelChoice = {
    id: string
    language: string
    model: Model
    label: string
}

const mounted = new WeakMap<HTMLElement, Cleanup>()
const refreshers = new WeakMap<HTMLElement, () => Promise<void>>()

function formatBytes(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return '—'
    const units = ['B', 'KiB', 'MiB', 'GiB']
    const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
    const value = bytes / 1024 ** exponent
    return `${exponent === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[exponent]}`
}

function getBrowserStatus(): BrowserStatus {
    const secure = typeof window !== 'undefined' && window.isSecureContext
    const wasm = typeof WebAssembly !== 'undefined' && typeof WebAssembly.instantiate === 'function'
    const worklet = typeof AudioWorkletNode !== 'undefined'
    const microphone = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
    return { supported: !BrowserCompatibility.issue(), secure, wasm, worklet, microphone }
}

function message(
    config: VoiceConfig,
    key: string,
    replacements: Record<string, string | number> = {},
): string {
    let value = config.messages[key] ?? key
    Object.entries(replacements).forEach(([name, replacement]) => {
        value = value.replaceAll(`{${name}}`, String(replacement))
    })
    return value
}

function createElement<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className?: string,
    text?: string,
): HTMLElementTagNameMap[K] {
    const element = document.createElement(tag)
    if (className) element.className = className
    if (text !== undefined) element.textContent = text
    return element
}

function statusClass(status: HTMLElement, kind: 'ready' | 'warning' | 'error' | 'neutral'): void {
    status.dataset.status = kind
}

function button(label: string, action: string, onClick: () => void, destructive = false): HTMLButtonElement {
    const element = createElement('button', 'fi-voice-diagnostics__action', label)
    element.type = 'button'
    element.dataset.voiceAction = action
    if (destructive) element.dataset.destructive = 'true'
    element.addEventListener('click', onClick)
    return element
}

function row(label: string, value: string, key: string): [HTMLElement, HTMLElement] {
    const item = createElement('div', 'fi-voice-diagnostics__row')
    item.dataset.voiceDiagnostic = key
    const title = createElement('dt', 'fi-voice-diagnostics__label', label)
    const content = createElement('dd', 'fi-voice-diagnostics__value', value)
    item.append(title, content)
    return [item, content]
}

function messageKeyPart(value: string): string {
    return value
        .toLowerCase()
        .replace(/[^a-z0-9]+/gu, '_')
        .replace(/^_|_$/gu, '')
}

function modelChoices(config: VoiceConfig, manager: ModelManager): ModelChoice[] {
    return Object.entries(config.manifest.models ?? {}).map(([id, model]) => {
        let language = model.languages[0] ?? id
        let resolvedModel = model
        try {
            const resolved = manager.resolve(id)
            // Keep the manifest key as the cache namespace. A custom resolver
            // may expose an alias, but diagnostics must never collapse two
            // configured bundles into one selector option.
            if (resolved.id === id) {
                language = resolved.language
                resolvedModel = resolved.model
            }
        } catch {
            // An unavailable bundle stays visible so its unsupported/error
            // state can be diagnosed instead of silently disappearing.
        }
        const key = `diag_language_${messageKeyPart(id)}`
        const translated = config.messages[key]
        return {
            id,
            language,
            model: resolvedModel,
            label: translated && translated !== key ? translated : language,
        }
    })
}

function initialModelId(config: VoiceConfig, manager: ModelManager, choices: ModelChoice[]): string {
    const wanted = config.defaults?.language?.trim() || 'ar'
    try {
        const resolved = manager.resolve(wanted)
        if (choices.some((choice) => choice.id === resolved.id)) return resolved.id
    } catch {
        // Fall through to the pinned Arabic default or the first configured
        // model for a deliberately single-model installation.
    }
    return choices.find((choice) => choice.id === 'ar')?.id ?? choices[0]?.id ?? 'ar'
}

/**
 * Mount the diagnostics panel into an empty `data-voice-diagnostics` element.
 * The screen never requests microphone access or downloads a model during
 * mounting. Both actions require a deliberate button press.
 */
export function diagnostics(
    element: HTMLElement,
    config: VoiceConfig,
    manager: ModelManager,
    signal: AbortSignal,
    start: (language?: string) => void,
    reset: () => Promise<void>,
): void {
    mounted.get(element)?.()

    const browser = getBrowserStatus()
    const choices = modelChoices(config, manager)
    let selectedModelId = initialModelId(config, manager, choices)
    const selectedChoice = (): ModelChoice | undefined =>
        choices.find((choice) => choice.id === selectedModelId)
    const modelInfo = (): Model | undefined => selectedChoice()?.model
    const languageLabel = (): string => selectedChoice()?.label ?? selectedModelId

    const root = createElement('section', 'fi-voice-diagnostics')
    root.dataset.voiceDiagnostics = 'panel'
    root.setAttribute('aria-labelledby', 'fi-voice-diagnostics-title')
    root.dir = config.locale.startsWith('ar') ? 'rtl' : 'ltr'

    const heading = createElement('div', 'fi-voice-diagnostics__heading')
    const title = createElement('h2', 'fi-voice-diagnostics__title', message(config, 'diag_title'))
    title.id = 'fi-voice-diagnostics-title'
    const subtitle = createElement('p', 'fi-voice-diagnostics__subtitle', message(config, 'diag_subtitle'))
    heading.append(title, subtitle)

    const notice = createElement('p', 'fi-voice-diagnostics__notice', message(config, 'diag_privacy'))
    notice.setAttribute('role', 'note')

    const languageControl = createElement('label', 'fi-voice-diagnostics__language')
    const languageLabelElement = createElement(
        'span',
        'fi-voice-diagnostics__language-label',
        message(config, 'diag_language'),
    )
    const modelSelector = createElement('select', 'fi-voice-diagnostics__language-select')
    modelSelector.dataset.voiceAction = 'language'
    modelSelector.setAttribute('aria-label', message(config, 'diag_language'))
    choices.forEach((choice) => {
        const option = createElement('option')
        option.value = choice.id
        option.textContent = choice.label
        option.selected = choice.id === selectedModelId
        modelSelector.append(option)
    })
    modelSelector.disabled = choices.length < 2
    languageControl.append(languageLabelElement, modelSelector)

    const list = createElement('dl', 'fi-voice-diagnostics__list')
    // Keep row insertion explicit so the `<dt>/<dd>` pair remains valid HTML.
    list.append(
        row(message(config, 'diag_engine'), message(config, 'diag_engine_value'), 'engine')[0],
        row(message(config, 'diag_model'), message(config, 'diag_model_unknown'), 'model')[0],
        row(
            message(config, 'diag_model_version'),
            modelInfo()?.version?.slice(0, 10) ?? '—',
            'model-version',
        )[0],
        row(message(config, 'diag_model_size'), formatBytes(modelInfo()?.model.bytes ?? 0), 'model-size')[0],
        row(message(config, 'diag_cache'), message(config, 'diag_storage_unknown'), 'cache')[0],
        row(message(config, 'diag_offline'), message(config, 'diag_offline_checking'), 'offline')[0],
        row(message(config, 'diag_microphone'), message(config, 'diag_microphone_unknown'), 'microphone')[0],
        row(
            message(config, 'diag_browser'),
            browser.supported
                ? message(config, 'diag_browser_supported')
                : message(config, 'diag_browser_unsupported'),
            'browser',
        )[0],
        row(
            message(config, 'diag_network'),
            navigator.onLine
                ? message(config, 'diag_network_online')
                : message(config, 'diag_network_offline'),
            'network',
        )[0],
        row(message(config, 'diag_storage'), message(config, 'diag_storage_unknown'), 'storage')[0],
    )
    const values = Object.fromEntries(
        Array.from(list.querySelectorAll<HTMLElement>('[data-voice-diagnostic]')).map((item) => [
            item.dataset.voiceDiagnostic,
            item.querySelector('dd'),
        ]),
    ) as Record<string, HTMLElement>
    const status = createElement('p', 'fi-voice-diagnostics__status')
    status.dataset.voiceDiagnosticStatus = ''
    status.setAttribute('role', 'status')
    status.setAttribute('aria-live', 'polite')
    const progress = createElement('progress', 'fi-voice-diagnostics__progress')
    progress.max = 1
    progress.value = 0
    progress.hidden = true
    progress.setAttribute(
        'aria-label',
        message(config, 'diag_model_downloading', { language: languageLabel() }),
    )
    const progressLabel = createElement('span', 'fi-voice-diagnostics__progress-label')
    progressLabel.hidden = true

    const actionList = createElement('div', 'fi-voice-diagnostics__actions')
    const actions: HTMLButtonElement[] = []
    let busy = false

    const state: DiagnosticState = {
        status,
        modelStatus: values.model,
        modelVersion: values['model-version'],
        modelSize: values['model-size'],
        cache: values.cache,
        offline: values.offline,
        microphone: values.microphone,
        browser: values.browser,
        network: values.network,
        storage: values.storage,
        progress,
        progressLabel,
        actions,
        mounted: true,
    }

    const setStatus = (text: string, kind: 'ready' | 'warning' | 'error' | 'neutral' = 'neutral'): void => {
        state.status.textContent = text
        statusClass(state.status, kind)
    }

    const setBusy = (value: boolean): void => {
        busy = value
        state.actions.forEach((action) => {
            action.disabled = value
        })
        modelSelector.disabled = value || choices.length < 2
    }

    const updateNetwork = (): void => {
        const online = navigator.onLine
        state.network.textContent = message(config, online ? 'diag_network_online' : 'diag_network_offline')
        state.network.parentElement?.toggleAttribute('data-offline', !online)
    }

    let microphonePermission: PermissionStatus | undefined
    const updateMicrophonePermission = (permission: PermissionState): void => {
        const label =
            permission === 'granted'
                ? 'diag_microphone_granted'
                : permission === 'denied'
                  ? 'diag_microphone_denied'
                  : 'diag_microphone_prompt'
        state.microphone.textContent = message(config, label)
        state.microphone.parentElement?.setAttribute(
            'data-status',
            permission === 'granted' ? 'ready' : permission === 'denied' ? 'error' : 'warning',
        )
    }
    const checkMicrophonePermission = async (): Promise<void> => {
        if (!navigator.permissions?.query || !browser.microphone) return
        try {
            microphonePermission = await navigator.permissions.query({ name: 'microphone' as PermissionName })
            updateMicrophonePermission(microphonePermission.state)
            microphonePermission.onchange = () =>
                updateMicrophonePermission(microphonePermission?.state ?? 'prompt')
        } catch {
            // Permissions API is optional. The explicit test action remains authoritative.
        }
    }

    const checkStorage = async (): Promise<void> => {
        if (!navigator.storage?.estimate) {
            state.storage.textContent = message(config, 'diag_storage_unknown')
            return
        }
        try {
            const estimate = await navigator.storage.estimate()
            const usage = estimate.usage ?? 0
            const quota = estimate.quota ?? 0
            state.storage.textContent = quota
                ? `${formatBytes(usage)} / ${formatBytes(quota)}`
                : formatBytes(usage)
        } catch {
            state.storage.textContent = message(config, 'diag_storage_unknown')
        }
    }

    const modelLabel = (modelStatus: ModelCheck['status']): string =>
        ({
            ready: message(config, 'diag_model_ready'),
            missing: message(config, 'diag_model_missing'),
            corrupted: message(config, 'diag_model_corrupted'),
            outdated: message(config, 'diag_model_outdated'),
            unsupported: message(config, 'diag_model_unsupported'),
        })[modelStatus]

    let checkSequence = 0
    const checkModel = async (showStatus = false): Promise<ModelCheck | undefined> => {
        if (signal.aborted || !state.mounted) return undefined
        const language = selectedModelId
        const sequence = ++checkSequence
        const current = (): boolean =>
            sequence === checkSequence && language === selectedModelId && !signal.aborted && state.mounted
        state.offline.textContent = message(config, 'diag_offline_checking')
        try {
            const result = await manager.check(language)
            if (!current()) return undefined
            const info = modelInfo()
            state.modelStatus.textContent = modelLabel(result.status)
            state.modelStatus.parentElement?.setAttribute(
                'data-status',
                result.status === 'ready' ? 'ready' : 'warning',
            )
            state.modelVersion.title = result.version ?? info?.version ?? ''
            state.modelVersion.textContent = state.modelVersion.title.slice(0, 10) || '—'
            // `check().bytes` is the complete verified voice cache (WASM,
            // worker, worklet, selected model and VAD), while this row remains
            // the selected compressed model's published size.
            state.modelSize.textContent = formatBytes(info?.model.bytes ?? 0)
            state.cache.textContent =
                result.bytes > 0 ? formatBytes(result.bytes) : message(config, 'diag_storage_unknown')
            state.cache.parentElement?.setAttribute(
                'data-status',
                result.status === 'ready' ? 'ready' : 'warning',
            )
            state.offline.textContent =
                result.status === 'ready'
                    ? message(config, 'diag_offline_ready')
                    : message(config, 'diag_offline_missing')
            state.offline.parentElement?.setAttribute(
                'data-status',
                result.status === 'ready' ? 'ready' : 'warning',
            )
            if (showStatus)
                setStatus(
                    result.status === 'ready'
                        ? message(config, 'diag_model_verified')
                        : modelLabel(result.status),
                    result.status === 'ready' ? 'ready' : 'warning',
                )
            await checkStorage()
            return result
        } catch (error) {
            if (current()) {
                state.offline.textContent = message(config, 'diag_offline_missing')
                state.modelStatus.textContent = message(config, 'diag_model_unknown')
                state.cache.textContent = message(config, 'diag_storage_unknown')
            }
            if (current() && showStatus)
                setStatus(message(config, errorCode(error, config.messages)), 'error')
            return undefined
        }
    }

    const download = async (): Promise<void> => {
        if (busy || signal.aborted) return
        setBusy(true)
        state.progress.hidden = false
        state.progressLabel.hidden = false
        state.progress.value = 0
        const language = selectedModelId
        const label = languageLabel()
        setStatus(message(config, 'diag_model_preparing', { language: label }), 'neutral')
        try {
            await reset()
            await manager.load(language, {
                cache: true,
                force: true,
                signal,
                onProgress: (loaded, total) => {
                    if (total > 0) state.progress.value = Math.min(1, loaded / total)
                    state.progressLabel.textContent = message(config, 'diag_progress', {
                        loaded: formatBytes(loaded),
                        total: formatBytes(total),
                    })
                },
            })
            state.progress.value = 1
            const result = await checkModel()
            if (result?.status === 'ready') setStatus(message(config, 'diag_model_verified'), 'ready')
            else if (result) setStatus(modelLabel(result.status), 'warning')
            else setStatus(message(config, 'diag_error'), 'error')
        } catch (error) {
            if (!signal.aborted) setStatus(message(config, errorCode(error, config.messages)), 'error')
        } finally {
            state.progress.hidden = true
            state.progressLabel.hidden = true
            setBusy(false)
            void checkStorage()
        }
    }

    const verify = async (): Promise<void> => {
        if (busy || signal.aborted) return
        setBusy(true)
        try {
            await reset()
            await checkModel(true)
        } catch (error) {
            if (!signal.aborted) setStatus(message(config, errorCode(error, config.messages)), 'error')
        } finally {
            setBusy(false)
        }
    }

    const testMicrophone = async (): Promise<void> => {
        if (busy || signal.aborted) return
        if (!browser.secure) {
            state.microphone.textContent = message(config, 'diag_microphone_unavailable')
            setStatus(message(config, 'diag_secure_context'), 'error')
            return
        }
        if (!browser.microphone) {
            state.microphone.textContent = message(config, 'diag_microphone_unavailable')
            setStatus(message(config, 'diag_browser_unsupported'), 'error')
            return
        }
        setBusy(true)
        setStatus(message(config, 'diag_microphone_prompt'), 'neutral')
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
            stream.getTracks().forEach((track) => track.stop())
            if (signal.aborted || !state.mounted) return
            state.microphone.textContent = message(config, 'diag_microphone_granted')
            state.microphone.parentElement?.setAttribute('data-status', 'ready')
            setStatus(message(config, 'diag_success'), 'ready')
        } catch (error) {
            const name = error instanceof DOMException ? error.name : ''
            state.microphone.textContent =
                name === 'NotAllowedError' || name === 'SecurityError'
                    ? message(config, 'diag_microphone_denied')
                    : message(config, 'diag_microphone_unavailable')
            state.microphone.parentElement?.setAttribute('data-status', 'error')
            setStatus(
                name === 'NotAllowedError'
                    ? message(config, 'diag_microphone_denied')
                    : message(config, 'diag_error'),
                'error',
            )
        } finally {
            setBusy(false)
        }
    }

    const remove = async (): Promise<void> => {
        if (busy || signal.aborted) return
        setBusy(true)
        try {
            await reset()
            await manager.remove(selectedModelId)
            setStatus(message(config, 'diag_model_removed'), 'ready')
            await checkModel()
        } catch {
            setStatus(message(config, 'diag_error'), 'error')
        } finally {
            setBusy(false)
            void checkStorage()
        }
    }

    const clear = async (): Promise<void> => {
        if (busy || signal.aborted) return
        setBusy(true)
        try {
            await reset()
            await manager.clear(selectedModelId)
            setStatus(message(config, 'diag_model_removed'), 'ready')
            await checkModel()
        } catch {
            setStatus(message(config, 'diag_error'), 'error')
        } finally {
            setBusy(false)
            void checkStorage()
        }
    }

    const downloadAction = button('', 'download', () => {
        void download()
    })
    const verifyAction = button(message(config, 'diag_verify'), 'verify', () => {
        void verify()
    })
    const retryAction = button(message(config, 'diag_retry'), 'retry', () => {
        void download()
    })
    const microphoneAction = button(message(config, 'diag_microphone_test'), 'microphone', () => {
        void testMicrophone()
    })
    const startAction = button(message(config, 'diag_start'), 'start', () => {
        if (!busy) start(selectedChoice()?.language ?? selectedModelId)
    })
    const removeAction = button(
        message(config, 'diag_remove'),
        'remove',
        () => {
            void remove()
        },
        true,
    )
    const clearAction = button(
        message(config, 'diag_clear'),
        'clear',
        () => {
            void clear()
        },
        true,
    )

    const updateLanguageLabels = (): void => {
        const replacements = { language: languageLabel() }
        downloadAction.textContent = message(config, 'diag_download', replacements)
        progress.setAttribute('aria-label', message(config, 'diag_model_downloading', replacements))
    }
    updateLanguageLabels()
    modelSelector.addEventListener('change', () => {
        if (busy || signal.aborted) {
            modelSelector.value = selectedModelId
            return
        }
        const next = modelSelector.value
        if (!choices.some((choice) => choice.id === next)) {
            modelSelector.value = selectedModelId
            return
        }
        selectedModelId = next
        updateLanguageLabels()
        setStatus(message(config, 'diag_offline_checking'), 'neutral')
        void checkModel(true)
    })

    actions.push(
        downloadAction,
        verifyAction,
        retryAction,
        microphoneAction,
        startAction,
        removeAction,
        clearAction,
    )
    actionList.append(...actions)

    const footer = createElement('div', 'fi-voice-diagnostics__footer')
    const revision = config.manifest.revision ? `TinyASR ${config.manifest.revision.slice(0, 10)}` : ''
    footer.textContent = revision
    if (config.manifest.revision) footer.title = config.manifest.revision

    root.append(heading, notice, languageControl, list, status, progress, progressLabel, actionList, footer)
    element.replaceChildren(root)

    const refresh = async (): Promise<void> => {
        await checkModel()
        await checkStorage()
    }
    const onOnline = (): void => updateNetwork()
    const onOffline = (): void => updateNetwork()
    const onModelReady = (): void => {
        void refresh()
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)

    // Capture reaches dynamically mounted fields even for non-bubbling events.
    document.addEventListener('voice-input:model-ready', onModelReady, true)
    const destroy = (): void => {
        if (!state.mounted) return
        state.mounted = false
        window.removeEventListener('online', onOnline)
        window.removeEventListener('offline', onOffline)
        document.removeEventListener('voice-input:model-ready', onModelReady, true)
        if (microphonePermission) microphonePermission.onchange = null
        signal.removeEventListener('abort', destroy)
        refreshers.delete(element)
        if (mounted.get(element) === destroy) mounted.delete(element)
    }
    signal.addEventListener('abort', destroy, { once: true })
    mounted.set(element, destroy)
    refreshers.set(element, refresh)

    state.browser.textContent = browser.supported
        ? message(config, 'diag_browser_supported')
        : message(config, 'diag_browser_unsupported')
    state.browser.parentElement?.setAttribute('data-status', browser.supported ? 'ready' : 'error')
    state.network.textContent = navigator.onLine
        ? message(config, 'diag_network_online')
        : message(config, 'diag_network_offline')
    void checkMicrophonePermission()
    void refresh()
}

/** Refresh a mounted diagnostics panel after model/cache work outside the UI. */
export async function refreshDiagnostics(element: HTMLElement): Promise<void> {
    await refreshers.get(element)?.()
}
