import type { FieldAdapter, InsertMode } from './FieldAdapter'
import { captureFieldIdentity, isSameFieldIdentity, isSensitiveField, type FieldIdentity } from './FieldAdapter'

/**
 * The small, public part of a Tiptap `Editor` used by this adapter.
 *
 * A host application supplies the instance explicitly. The package does not
 * inspect Alpine component internals or walk Filament's private editor state.
 */
export interface TiptapEditorLike {
    state: {
        doc: { content: { size: number } }
        selection: { from: number; to: number }
        schema: { text(value: string): unknown }
    }
    commands: {
        insertContentAt(range: { from: number; to: number }, content: unknown): boolean
        undo?(): boolean
    }
    getText(options?: { blockSeparator?: string }): string
    getJSON?(): unknown
    isDestroyed?: boolean
    isEditable?: boolean
}

export interface CodeMirrorPosition {
    line: number
    ch: number
}

/** Public CodeMirror 5 methods used by EasyMDE's `codemirror` property. */
export interface CodeMirrorEditorLike {
    getValue(): string
    listSelections?(): Array<{ anchor: CodeMirrorPosition; head: CodeMirrorPosition }>
    getCursor?(which?: 'anchor' | 'head' | 'from' | 'to' | 'start' | 'end'): CodeMirrorPosition
    indexFromPos?(position: CodeMirrorPosition): number
    posFromIndex?(index: number): CodeMirrorPosition
    replaceRange(value: string, from: CodeMirrorPosition, to?: CodeMirrorPosition, origin?: string): void
    getOption?(name: string): unknown
    undo?(): void
    isClean?(): boolean
}

/** EasyMDE exposes its CodeMirror 5 instance through this documented property. */
export interface EasyMdeEditorLike {
    codemirror: CodeMirrorEditorLike
}

export type RegisteredEditor =
    { kind: 'tiptap'; editor: TiptapEditorLike } | { kind: 'codemirror'; editor: CodeMirrorEditorLike }

const registeredEditors = new WeakMap<HTMLElement, RegisteredEditor>()

export function registerTiptapEditor(element: HTMLElement, editor: TiptapEditorLike): () => void {
    registeredEditors.set(element, { kind: 'tiptap', editor })
    return () => unregisterEditor(element, editor)
}

export function registerCodeMirrorEditor(
    element: HTMLElement,
    editor: CodeMirrorEditorLike | EasyMdeEditorLike,
): () => void {
    const codeMirror = 'codemirror' in editor ? editor.codemirror : editor
    registeredEditors.set(element, { kind: 'codemirror', editor: codeMirror })
    return () => unregisterEditor(element, codeMirror)
}

export function unregisterEditor(element: HTMLElement, editor?: object): void {
    const entry = registeredEditors.get(element)
    if (!entry || (editor && entry.editor !== editor)) return
    registeredEditors.delete(element)
}

export function getRegisteredEditor(element: HTMLElement): RegisteredEditor | undefined {
    const entry = registeredEditors.get(element)
    if (!entry || !element.isConnected || (entry.kind === 'tiptap' && entry.editor.isDestroyed === true)) {
        if (entry) registeredEditors.delete(element)
        return undefined
    }
    return entry
}

function fingerprint(editor: TiptapEditorLike): string {
    if (typeof editor.getJSON === 'function') {
        try {
            return JSON.stringify(editor.getJSON())
        } catch {
            // Some host wrappers expose getJSON conditionally while the editor
            // is being mounted. Text remains a safe fallback fingerprint.
        }
    }
    return editor.getText({ blockSeparator: '\n' })
}

function tiptapEnd(editor: TiptapEditorLike): number {
    // ProseMirror's document content size is public. The final valid text
    // insertion position is one position before the closing document token.
    return Math.max(1, editor.state.doc.content.size - 1)
}

function tiptapRange(
    editor: TiptapEditorLike,
    mode: InsertMode,
    from: number,
    to: number,
): { from: number; to: number } {
    if (mode === 'replace') return { from: 1, to: Math.max(1, editor.state.doc.content.size - 1) }
    if (mode === 'append' || mode === 'newLine') {
        const end = tiptapEnd(editor)
        return { from: end, to: end }
    }
    if (mode === 'prepend') return { from: 1, to: 1 }
    return { from, to }
}

class TiptapFieldAdapter implements FieldAdapter {
    private readonly initialText: string
    private readonly initialFingerprint: string
    private readonly initialFrom: number
    private readonly initialTo: number
    private readonly identity: FieldIdentity
    private insertedFingerprint: string | null = null

    constructor(
        readonly element: HTMLElement,
        private readonly editor: TiptapEditorLike,
    ) {
        this.identity = captureFieldIdentity(element)
        this.initialText = editor.getText({ blockSeparator: '\n' })
        this.initialFingerprint = fingerprint(editor)
        this.initialFrom = editor.state.selection.from
        this.initialTo = editor.state.selection.to
    }

    get value(): string {
        return this.editor.getText({ blockSeparator: '\n' })
    }

    get hasSelection(): boolean {
        return this.initialFrom !== this.initialTo
    }

    valid(): boolean {
        return (
            isSameFieldIdentity(this.element, this.identity) &&
            !isSensitiveField(this.element) &&
            this.editor.isDestroyed !== true &&
            this.editor.isEditable !== false
        )
    }

    insert(text: string, mode: InsertMode): () => void {
        if (!this.valid()) throw new Error('invalidField')
        if (!text) throw new Error('noSpeech')
        if (fingerprint(this.editor) !== this.initialFingerprint) throw new Error('changed')

        const content = this.editor.state.schema.text(text)
        const range = tiptapRange(this.editor, mode, this.initialFrom, this.initialTo)
        let insertion = content
        if (mode === 'append' || mode === 'newLine')
            insertion = this.editor.state.schema.text(
                this.initialText ? (mode === 'newLine' ? '\n' : ' ') + text : text,
            )
        if (mode === 'prepend') insertion = this.editor.state.schema.text(this.initialText ? text + ' ' : text)

        if (!this.editor.commands.insertContentAt(range, insertion)) throw new Error('processingFailed')
        this.insertedFingerprint = fingerprint(this.editor)
        let undone = false
        return () => {
            if (
                undone ||
                !this.valid() ||
                !this.insertedFingerprint ||
                fingerprint(this.editor) !== this.insertedFingerprint
            )
                return
            undone = true
            // Calling the editor's public undo command preserves its document
            // schema and history. We intentionally do not restore JSON/HTML.
            this.editor.commands.undo?.()
        }
    }
}

function comparePosition(a: CodeMirrorPosition, b: CodeMirrorPosition): number {
    return a.line === b.line ? a.ch - b.ch : a.line - b.line
}

function codeMirrorPosition(editor: CodeMirrorEditorLike, index: number, value: string): CodeMirrorPosition {
    if (editor.posFromIndex) return editor.posFromIndex(index)
    const lines = value.split('\n')
    let remaining = index
    for (let line = 0; line < lines.length; line++) {
        if (remaining <= lines[line].length) return { line, ch: remaining }
        remaining -= lines[line].length + 1
    }
    return { line: lines.length - 1, ch: lines.at(-1)?.length ?? 0 }
}

function codeMirrorSelection(
    editor: CodeMirrorEditorLike,
    value: string,
): { from: CodeMirrorPosition; to: CodeMirrorPosition } {
    const selections = editor.listSelections?.()
    if (selections?.length) {
        if (selections.length > 1) throw new Error('multipleSelections')
        const { anchor, head } = selections[0]
        return comparePosition(anchor, head) <= 0 ? { from: anchor, to: head } : { from: head, to: anchor }
    }
    const from =
        editor.getCursor?.('from') ??
        editor.getCursor?.('start') ??
        codeMirrorPosition(editor, value.length, value)
    const to = editor.getCursor?.('to') ?? editor.getCursor?.('end') ?? from
    return comparePosition(from, to) <= 0 ? { from, to } : { from: to, to: from }
}

class CodeMirrorFieldAdapter implements FieldAdapter {
    private readonly initialValue: string
    private readonly initialFrom: CodeMirrorPosition
    private readonly initialTo: CodeMirrorPosition
    private readonly identity: FieldIdentity
    private insertedValue: string | null = null

    constructor(
        readonly element: HTMLElement,
        private readonly editor: CodeMirrorEditorLike,
    ) {
        this.identity = captureFieldIdentity(element)
        this.initialValue = editor.getValue()
        const selection = codeMirrorSelection(editor, this.initialValue)
        this.initialFrom = selection.from
        this.initialTo = selection.to
    }

    get value(): string {
        return this.editor.getValue()
    }
    get hasSelection(): boolean {
        return comparePosition(this.initialFrom, this.initialTo) !== 0
    }

    valid(): boolean {
        return (
            isSameFieldIdentity(this.element, this.identity) &&
            !isSensitiveField(this.element) &&
            this.editor.getOption?.('readOnly') !== true &&
            this.editor.getOption?.('readOnly') !== 'nocursor'
        )
    }

    insert(text: string, mode: InsertMode): () => void {
        if (!this.valid()) throw new Error('invalidField')
        if (!text) throw new Error('noSpeech')
        if (this.editor.getValue() !== this.initialValue) throw new Error('changed')

        const start = { line: 0, ch: 0 }
        const end = codeMirrorPosition(this.editor, this.initialValue.length, this.initialValue)
        let from = this.initialFrom
        let to = this.initialTo
        let value = text
        if (mode === 'replace') {
            from = start
            to = end
        } else if (mode === 'append' || mode === 'newLine') {
            from = end
            to = end
            value = this.initialValue ? (mode === 'newLine' ? '\n' : ' ') + text : text
        } else if (mode === 'prepend') {
            from = start
            to = start
            value = this.initialValue ? text + ' ' : text
        }

        this.editor.replaceRange(value, from, to, '+voice-input')
        this.insertedValue = this.editor.getValue()
        let undone = false
        return () => {
            if (undone || !this.valid() || this.editor.getValue() !== this.insertedValue) return
            undone = true
            this.editor.undo?.()
        }
    }
}

export function adaptTiptap(element: HTMLElement): FieldAdapter | null {
    const entry = getRegisteredEditor(element)
    return entry?.kind === 'tiptap' ? new TiptapFieldAdapter(element, entry.editor) : null
}

export function adaptCodeMirror(element: HTMLElement): FieldAdapter | null {
    const entry = getRegisteredEditor(element)
    return entry?.kind === 'codemirror' ? new CodeMirrorFieldAdapter(element, entry.editor) : null
}

export const editorAdapters = {
    tiptap: adaptTiptap,
    codemirror: adaptCodeMirror,
    registerTiptapEditor,
    registerCodeMirrorEditor,
    unregisterEditor,
}
