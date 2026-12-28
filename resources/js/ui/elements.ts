export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') {
    const node = document.createElement(tag)
    if (cls) node.className = 'fvi-' + cls
    if (text) node.textContent = text
    return node
}

export function button(label: string, action: string, click: () => void, style = '') {
    const node = el('button', 'button', label)
    node.type = 'button'
    node.dataset.voiceAction = action
    if (style) node.classList.add('fvi-' + style)
    node.addEventListener('click', click)
    return node
}

/** Reconstruct trusted Filament icon path geometry. Never inject raw SVG markup. */
export function icon(source?: string) {
    const ns = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(ns, 'svg')
    svg.setAttribute('aria-hidden', 'true')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('fill', 'none')
    svg.setAttribute('stroke', 'currentColor')
    svg.setAttribute('stroke-width', '1.7')
    svg.setAttribute('stroke-linecap', 'round')
    svg.setAttribute('stroke-linejoin', 'round')
    const markup = source && new DOMParser().parseFromString(source, 'image/svg+xml').querySelector('svg')
    if (markup) {
        svg.setAttribute('viewBox', markup.getAttribute('viewBox') || '0 0 24 24')
        if (markup.getAttribute('fill') === 'currentColor') {
            svg.setAttribute('fill', 'currentColor')
            svg.setAttribute('stroke', 'none')
        }
        for (const path of markup.querySelectorAll('path')) {
            const copy = document.createElementNS(ns, 'path')
            copy.setAttribute('d', path.getAttribute('d') || '')
            svg.append(copy)
        }
    }
    if (!svg.childElementCount) {
        const path = document.createElementNS(ns, 'path')
        path.setAttribute('d', 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0z M5 10v1a7 7 0 0 0 14 0v-1 M12 18v4 M9 22h6')
        svg.append(path)
    }
    return svg
}

export function errorCode(error: unknown, messages: Record<string, string>) {
    const names: Record<string, string> = {
        permissionDenied: 'denied',
        microphoneUnavailable: 'unavailable',
        microphoneInUse: 'busy',
        workletUnavailable: 'worklet',
        insecureContext: 'insecure',
        deviceDisconnected: 'interrupted',
        audioBackpressure: 'interrupted',
        captureFailed: 'interrupted',
        network: navigator.onLine ? 'download' : 'offline',
        integrity: 'corrupted',
        manifest: 'corrupted',
        missingAsset: 'missingAsset',
        workerFailed: 'worker',
        workerMessageFailed: 'worker',
        workerUnavailable: 'worker',
        workerTimeout: 'timeout',
        modelMissing: 'missing',
        browserUnsupported: 'unsupported',
        unsupported: 'unsupported',
        languageUnsupported: 'languageUnsupported',
        NotAllowedError: 'denied',
        SecurityError: 'denied',
        NotFoundError: 'unavailable',
        NotReadableError: 'busy',
        OverconstrainedError: 'unavailable',
        AbortError: 'interrupted',
        QuotaExceededError: 'storage',
        TimeoutError: 'timeout',
        CompileError: 'unsupported',
        RuntimeError: 'memory',
        RangeError: 'memory',
    }
    if (error instanceof Error || error instanceof DOMException) {
        const code = 'code' in error ? String(error.code) : ''
        if (Object.hasOwn(names, code)) return names[code]
        if (Object.hasOwn(messages, code)) return code
        if (Object.hasOwn(names, error.message)) return names[error.message]
        if (Object.hasOwn(messages, error.message)) return error.message
        if (Object.hasOwn(names, error.name)) return names[error.name]
    }
    return 'processingFailed'
}

export function notify(label: string, undo?: () => void, caption = '') {
    document.querySelector('.fvi-toast')?.remove()
    const toast = el('div', 'toast', label)
    toast.setAttribute('role', 'status')
    if (undo)
        toast.append(
            button(caption, 'undo', () => {
                undo()
                toast.remove()
            }),
        )
    document.body.append(toast)
    window.setTimeout(() => toast.remove(), undo ? 15000 : 5000)
}
