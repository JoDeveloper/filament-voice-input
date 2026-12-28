/** Feature checks only. No permissions, inference or network activity. */
export class BrowserCompatibility {
    static issue(): string | null {
        if (!globalThis.isSecureContext) return 'insecure'
        if (
            !globalThis.WebAssembly ||
            !globalThis.Worker ||
            typeof globalThis.crypto?.subtle?.digest !== 'function' ||
            typeof globalThis.URL?.createObjectURL !== 'function' ||
            typeof globalThis.URL?.revokeObjectURL !== 'function' ||
            !globalThis.DecompressionStream ||
            typeof globalThis.HTMLDialogElement?.prototype?.showModal !== 'function'
        )
            return 'unsupported'
        try {
            // A module returning v128 via i32.const 0 and i8x16.splat.
            if (
                !WebAssembly.validate(
                    new Uint8Array([
                        0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 8, 1, 6, 0, 65,
                        0, 253, 15, 11,
                    ]),
                )
            )
                return 'unsupported'
        } catch {
            return 'unsupported'
        }
        if (!globalThis.AudioContext || !globalThis.AudioWorkletNode) return 'worklet'
        if (!navigator.mediaDevices?.getUserMedia) return 'unavailable'
        return null
    }
}

export function matchesShortcut(shortcut: string, event: KeyboardEvent) {
    const parts = shortcut
        .toLowerCase()
        .split('+')
        .map((s) => s.trim())
    const keys = new Set(parts)
    if (keys.size !== parts.length || keys.has('')) return false
    const primary = parts.filter((part) => !['ctrl', 'alt', 'shift', 'meta'].includes(part))
    const key = event.key === ' ' ? 'space' : event.key.toLowerCase()
    return (
        !event.repeat &&
        !event.isComposing &&
        primary.length === 1 &&
        primary[0] === key &&
        event.ctrlKey === keys.has('ctrl') &&
        event.altKey === keys.has('alt') &&
        event.shiftKey === keys.has('shift') &&
        event.metaKey === keys.has('meta')
    )
}
