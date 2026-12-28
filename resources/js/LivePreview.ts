import type { VoiceOptions } from '../../vendor/jodeveloper/filament-voice-input/types/types'
import type { FieldAdapter } from '../../vendor/jodeveloper/filament-voice-input/types/adapters/FieldAdapter'

/** Paint provisional speech over a native field without dispatching input or changing Livewire state. */
export class LivePreview {
    readonly element = document.createElement('div')
    private before = document.createElement('span')
    private after = document.createElement('span')
    private caret = document.createElement('span')
    private host?: HTMLElement
    private originalParent?: ParentNode | null
    private nextSibling?: ChildNode | null
    private resize?: ResizeObserver
    private mounted = false

    constructor(
        private field: FieldAdapter,
        private options: Pick<VoiceOptions, 'language' | 'insertMode'>,
        private partial: HTMLDivElement,
    ) {
        this.element.className = 'fvi-preview'
        this.element.setAttribute('aria-hidden', 'true')
        this.before.className = 'fvi-preview-before'
        this.after.className = 'fvi-preview-after'
        this.caret.className = 'fvi-preview-caret'
    }

    mount(): this {
        if (this.mounted) return this
        this.mounted = true
        const source = this.field.element
        const host = source.parentElement
        if (!host || !this.field.preview) return this
        this.host = host
        if (getComputedStyle(host).position === 'static') host.classList.add('fvi-preview-host')
        this.originalParent = this.partial.parentNode
        this.nextSibling = this.partial.nextSibling
        const single = source instanceof HTMLInputElement
        this.element.classList.add(single ? 'fvi-preview-input' : 'fvi-preview-textarea')
        const style = getComputedStyle(source)
        for (const name of [
            'fontFamily',
            'fontSize',
            'fontWeight',
            'fontStyle',
            'lineHeight',
            'letterSpacing',
            'textAlign',
            'textIndent',
            'textTransform',
            'direction',
            'paddingTop',
            'paddingRight',
            'paddingBottom',
            'paddingLeft',
            'wordBreak',
            'overflowWrap',
        ] as const)
            this.element.style[name] = style[name]
        this.element.style.color = style.color
        this.partial.lang = this.options.language.replaceAll('_', '-')
        this.partial.dir = 'auto'
        this.element.append(this.before, this.partial, this.after)
        host.append(this.element)
        source.classList.add('fvi-preview-source')
        source.addEventListener('scroll', this.syncScroll)
        window.addEventListener('resize', this.layout)
        if (typeof ResizeObserver !== 'undefined') {
            this.resize = new ResizeObserver(this.layout)
            this.resize.observe(source)
            this.resize.observe(host)
        }
        this.layout()
        this.update('')
        return this
    }

    update(text: string): void {
        if (!this.mounted) return
        if (!this.host || !this.field.preview) {
            this.partial.textContent = text
            return
        }
        const parts = this.field.preview(text, this.options.insertMode)
        if (this.before.textContent !== parts.before) this.before.textContent = parts.before
        if (this.after.textContent !== parts.after) this.after.textContent = parts.after
        // Only the last, still changing word is underlined. Never interpret dictated markup.
        const split = parts.draft.lastIndexOf(' ') + 1
        const word = document.createElement('span')
        word.className = 'fvi-current-word'
        word.textContent = parts.draft.slice(split)
        this.partial.replaceChildren(parts.draft.slice(0, split), word, this.caret)
        if (text) this.followCaret()
        else this.syncScroll()
    }

    unmount(): void {
        this.mounted = false
        if (!this.host) return
        this.resize?.disconnect()
        this.field.element.removeEventListener('scroll', this.syncScroll)
        window.removeEventListener('resize', this.layout)
        this.field.element.classList.remove('fvi-preview-source')
        this.host.classList.remove('fvi-preview-host')
        this.host = undefined
        this.element.remove()
        this.partial.remove()
        if (this.originalParent?.isConnected) {
            const next = this.nextSibling?.parentNode === this.originalParent ? this.nextSibling : null
            this.originalParent.insertBefore(this.partial, next)
        }
    }

    private layout = () => {
        if (!this.host) return
        const source = this.field.element.getBoundingClientRect()
        const host = this.host.getBoundingClientRect()
        const style = this.element.style
        style.left = `${source.left - host.left - this.host.clientLeft + this.host.scrollLeft}px`
        style.top = `${source.top - host.top - this.host.clientTop + this.host.scrollTop}px`
        style.width = `${source.width}px`
        style.height = `${source.height}px`
        if (this.partial.textContent) this.followCaret()
        else this.syncScroll()
    }

    private syncScroll = () => {
        this.element.scrollTop = this.field.element.scrollTop
        this.element.scrollLeft = this.field.element.scrollLeft
    }

    private followCaret() {
        // Scroll the mirror alone. scrollIntoView would also move the form or its enclosing slide-over.
        const box = this.element.getBoundingClientRect()
        const caret = this.caret.getBoundingClientRect()
        if (caret.bottom > box.bottom - 4) this.element.scrollTop += caret.bottom - box.bottom + 4
        else if (caret.top < box.top + 4) this.element.scrollTop += caret.top - box.top - 4
        if (caret.right > box.right - 6) this.element.scrollLeft += caret.right - box.right + 6
        else if (caret.left < box.left + 6) this.element.scrollLeft += caret.left - box.left - 6
    }
}
