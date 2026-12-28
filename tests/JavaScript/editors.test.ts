// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
// CodeMirror 5 is CommonJS and does not ship TypeScript declarations.
// Vitest bundles this import against the real browser editor implementation.
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import CodeMirror from 'codemirror'
import {
    adaptCodeMirror,
    adaptTiptap,
    editorAdapters,
    getRegisteredEditor,
    registerCodeMirrorEditor,
    registerTiptapEditor,
    unregisterEditor,
} from '../../resources/js/adapters/Editors'

class FakeTiptap {
    value: string
    format = 'plain'
    private history: string[] = []
    isDestroyed = false
    isEditable = true
    state = {
        doc: { content: { size: 0 } },
        selection: { from: 1, to: 1 },
        schema: { text: (text: string) => ({ text }) },
    }
    commands = {
        insertContentAt: (range: { from: number; to: number }, content: { text: string }) => {
            this.history.push(this.value)
            const from = Math.max(0, range.from - 1)
            const to = Math.max(from, range.to - 1)
            this.value = this.value.slice(0, from) + content.text + this.value.slice(to)
            this.sync()
            return true
        },
        undo: () => {
            const value = this.history.pop()
            if (value === undefined) return false
            this.value = value
            this.sync()
            return true
        },
    }

    constructor(value: string) {
        this.value = value
        this.sync()
    }

    getText(): string {
        return this.value
    }
    getJSON(): unknown {
        return { type: 'doc', format: this.format, content: this.value }
    }
    sync(): void {
        this.state.doc.content.size = this.value.length + 2
        this.state.selection.from = Math.min(this.state.selection.from, this.value.length + 1)
        this.state.selection.to = Math.min(this.state.selection.to, this.value.length + 1)
    }
}

class FakeCodeMirror {
    value: string
    selection = { anchor: { line: 0, ch: 0 }, head: { line: 0, ch: 0 } }
    readOnly = false
    private history: string[] = []

    constructor(value: string) {
        this.value = value
    }
    getValue(): string {
        return this.value
    }
    getOption(name: string): unknown {
        return name === 'readOnly' ? this.readOnly : undefined
    }
    listSelections() {
        return [this.selection]
    }
    indexFromPos(position: { line: number; ch: number }): number {
        const lines = this.value.split('\n')
        let index = 0
        for (let line = 0; line < position.line; line++) index += (lines[line]?.length ?? 0) + 1
        return index + position.ch
    }
    posFromIndex(index: number) {
        const lines = this.value.split('\n')
        let remaining = index
        for (let line = 0; line < lines.length; line++) {
            if (remaining <= lines[line].length) return { line, ch: remaining }
            remaining -= lines[line].length + 1
        }
        return { line: lines.length - 1, ch: lines.at(-1)?.length ?? 0 }
    }
    replaceRange(value: string, from: { line: number; ch: number }, to = from): void {
        const start = this.indexFromPos(from)
        const end = this.indexFromPos(to)
        this.history.push(this.value)
        this.value = this.value.slice(0, start) + value + this.value.slice(end)
    }
    undo(): void {
        const value = this.history.pop()
        if (value !== undefined) this.value = value
    }
}

function element(name = 'notes'): HTMLElement {
    const node = document.createElement('div')
    node.dataset.fieldName = name
    document.body.append(node)
    return node
}

afterEach(() => {
    document.body.replaceChildren()
})

describe('registered Tiptap adapter', () => {
    it('uses insertContentAt with a plain text node and restores through public undo', () => {
        const node = element()
        const editor = new FakeTiptap('قديم')
        editor.state.selection = { from: 3, to: 3 }
        registerTiptapEditor(node, editor)

        const adapter = adaptTiptap(node)
        expect(adapter?.value).toBe('قديم')
        expect(adapter?.hasSelection).toBe(false)
        const undo = adapter?.insert('جديد', 'cursor')
        expect(editor.value).toBe('قدجديديم')
        undo?.()
        expect(editor.value).toBe('قديم')
    })

    it('keeps append, prepend and replace operations inside the editor document', () => {
        const node = element()
        const editor = new FakeTiptap('قديم')
        registerTiptapEditor(node, editor)
        adaptTiptap(node)?.insert('ملحق', 'append')
        expect(editor.value).toBe('قديم ملحق')

        const second = element('second')
        const secondEditor = new FakeTiptap('قديم')
        registerTiptapEditor(second, secondEditor)
        adaptTiptap(second)?.insert('مقدمة', 'prepend')
        expect(secondEditor.value).toBe('مقدمة قديم')

        const third = element('third')
        const thirdEditor = new FakeTiptap('قديم')
        registerTiptapEditor(third, thirdEditor)
        adaptTiptap(third)?.insert('بديل', 'replace')
        expect(thirdEditor.value).toBe('بديل')
    })

    it('rejects a formatting or content change and never restores JSON directly', () => {
        const node = element()
        const editor = new FakeTiptap('قديم')
        registerTiptapEditor(node, editor)
        const adapter = adaptTiptap(node)
        editor.format = 'bold'
        expect(() => adapter?.insert('نص', 'cursor')).toThrow('changed')
        expect(adaptTiptap(element('unregistered'))).toBeNull()
    })
})

describe('registered CodeMirror and EasyMDE adapters', () => {
    it('supports cursor, append and newline insertion with CodeMirror positions', () => {
        const node = element()
        const editor = new FakeCodeMirror('قديم')
        editor.selection = { anchor: { line: 0, ch: 2 }, head: { line: 0, ch: 2 } }
        registerCodeMirrorEditor(node, editor)
        adaptCodeMirror(node)?.insert('جديد', 'cursor')
        expect(editor.value).toBe('قدجديديم')

        const appendNode = element('append')
        const appendEditor = new FakeCodeMirror('قديم')
        registerCodeMirrorEditor(appendNode, { codemirror: appendEditor })
        adaptCodeMirror(appendNode)?.insert('سطر', 'newLine')
        expect(appendEditor.value).toBe('قديم\nسطر')
        expect(adaptCodeMirror(appendNode)?.value).toBe('قديم\nسطر')
    })

    it('undoes only an unchanged voice insertion and unregisters safely', () => {
        const node = element()
        const editor = new FakeCodeMirror('قديم')
        registerCodeMirrorEditor(node, editor)
        const undo = adaptCodeMirror(node)?.insert('نص', 'append')
        expect(editor.value).toBe('قديم نص')
        undo?.()
        expect(editor.value).toBe('قديم')

        const changedNode = element('changed')
        const changed = new FakeCodeMirror('قديم')
        registerCodeMirrorEditor(changedNode, changed)
        const changedUndo = adaptCodeMirror(changedNode)?.insert('نص', 'append')
        changed.value += ' يدوي'
        changedUndo?.()
        expect(changed.value).toBe('قديم نص يدوي')

        unregisterEditor(node, editor)
        expect(adaptCodeMirror(node)).toBeNull()
    })

    it('rejects read-only and multi-selection editor states', () => {
        const node = element()
        const editor = new FakeCodeMirror('قديم')
        editor.readOnly = true
        registerCodeMirrorEditor(node, editor)
        expect(() => adaptCodeMirror(node)?.insert('نص', 'append')).toThrow('invalidField')

        const multiNode = element('multi')
        const multi = new FakeCodeMirror('قديم')
        multi.listSelections = () => [multi.selection, multi.selection]
        expect(() => registerCodeMirrorEditor(multiNode, multi) && adaptCodeMirror(multiNode)).toThrow(
            'multipleSelections',
        )

        const noCursorNode = element('nocursor')
        const noCursor = new FakeCodeMirror('قديم')
        noCursor.getOption = (name) => (name === 'readOnly' ? 'nocursor' : undefined)
        registerCodeMirrorEditor(noCursorNode, noCursor)
        expect(() => adaptCodeMirror(noCursorNode)?.insert('نص', 'append')).toThrow('invalidField')

        const staleNode = element('stale')
        const stale = new FakeCodeMirror('قديم')
        registerCodeMirrorEditor(staleNode, stale)
        staleNode.remove()
        expect(adaptCodeMirror(staleNode)).toBeNull()
    })

    it('guards editor undo when Livewire identity changes without changing content', () => {
        const tiptapNode = element('tiptap-identity')
        tiptapNode.setAttribute('wire:key', 'editor-a')
        const tiptap = new FakeTiptap('قديم')
        registerTiptapEditor(tiptapNode, tiptap)
        const tiptapUndo = adaptTiptap(tiptapNode)?.insert('نص', 'append')
        expect(tiptap.value).toBe('قديم نص')
        tiptapNode.setAttribute('wire:key', 'editor-b')
        tiptapUndo?.()
        expect(tiptap.value).toBe('قديم نص')

        const codeNode = element('codemirror-identity')
        codeNode.setAttribute('wire:id', 'component-a')
        const code = new FakeCodeMirror('قديم')
        registerCodeMirrorEditor(codeNode, code)
        const codeUndo = adaptCodeMirror(codeNode)?.insert('نص', 'append')
        expect(code.value).toBe('قديم نص')
        codeNode.setAttribute('wire:id', 'component-b')
        codeUndo?.()
        expect(code.value).toBe('قديم نص')
    })

    it('does not let a stale unregister callback remove a replacement editor', () => {
        const node = element('replacement')
        const first = new FakeCodeMirror('الأول')
        const second = new FakeCodeMirror('الثاني')
        const unregisterFirst = registerCodeMirrorEditor(node, first)
        registerCodeMirrorEditor(node, second)

        unregisterFirst()

        expect(getRegisteredEditor(node)).toEqual({ kind: 'codemirror', editor: second })
        expect(editorAdapters.codemirror(node)?.value).toBe('الثاني')
        unregisterEditor(node, second)
        expect(getRegisteredEditor(node)).toBeUndefined()
    })

    it('falls back to public cursor and line conversion methods when optional helpers are absent', () => {
        const node = element('fallback')
        const base = new FakeCodeMirror('قديم\nسطر')
        const editor = {
            getValue: () => base.getValue(),
            getCursor: () => ({ line: 1, ch: 2 }),
            replaceRange: base.replaceRange.bind(base),
            undo: base.undo.bind(base),
        }
        registerCodeMirrorEditor(node, editor)

        const adapter = adaptCodeMirror(node)
        expect(adapter?.hasSelection).toBe(false)
        adapter?.insert('جديد', 'cursor')
        expect(base.value).toBe('قديم\nسطجديدر')
    })

    it('drops a registered editor once its host is disconnected', () => {
        const node = document.createElement('div')
        const editor = new FakeTiptap('قديم')
        registerTiptapEditor(node, editor)

        expect(getRegisteredEditor(node)).toBeUndefined()
        expect(adaptTiptap(node)).toBeNull()
    })
})

describe('real editor integrations', () => {
    it('keeps Tiptap marks, inserts recognized markup as plain text, and undoes safely', () => {
        const node = element('tiptap-real')
        const editor = new Editor({
            extensions: [StarterKit],
            content: '<p><strong>قديم</strong> نص</p>',
        })
        editor.commands.setTextSelection(3)
        const unregister = registerTiptapEditor(node, editor)
        const adapter = adaptTiptap(node)
        const undo = adapter?.insert('<script>تنبيه</script>', 'cursor')

        expect(editor.getText()).toContain('<script>تنبيه</script>')
        expect(editor.getHTML()).toContain('<strong>قد')
        expect(editor.getHTML()).not.toContain('<script>')
        expect(editor.getHTML()).toContain('&lt;script&gt;')

        undo?.()
        expect(editor.getText()).toBe('قديم نص')
        expect(editor.getHTML()).toContain('<strong>قديم</strong>')
        unregister()
        editor.destroy()
    })

    it('uses Tiptap selection positions and preserves the original document after undo', () => {
        const node = element('tiptap-selection')
        const editor = new Editor({ extensions: [StarterKit], content: '<p>قديم نص</p>' })
        editor.commands.setTextSelection({ from: 1, to: 5 })
        const unregister = registerTiptapEditor(node, editor)
        const adapter = adaptTiptap(node)
        expect(adapter?.hasSelection).toBe(true)
        const undo = adapter?.insert('جديد', 'replaceSelection')
        expect(editor.getText()).toBe('جديد نص')
        undo?.()
        expect(editor.getText()).toBe('قديم نص')
        unregister()
        editor.destroy()
    })

    it('uses the real CodeMirror 5 public document methods and history', () => {
        const node = element('codemirror-real')
        const rangePrototype = globalThis.Range?.prototype
        const previousRect = rangePrototype?.getBoundingClientRect
        const previousRects = rangePrototype?.getClientRects
        if (rangePrototype) {
            Object.defineProperty(rangePrototype, 'getBoundingClientRect', {
                configurable: true,
                value: () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }),
            })
            Object.defineProperty(rangePrototype, 'getClientRects', {
                configurable: true,
                value: () => [],
            })
        }
        try {
            const editor = CodeMirror(node, { value: 'قديم', lineWrapping: true })
            editor.setCursor({ line: 0, ch: 2 })
            const unregister = registerCodeMirrorEditor(node, editor)
            const adapter = adaptCodeMirror(node)
            const undo = adapter?.insert('جديد', 'cursor')
            expect(editor.getValue()).toBe('قدجديديم')
            undo?.()
            expect(editor.getValue()).toBe('قديم')

            editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 4 })
            const selectionAdapter = adaptCodeMirror(node)
            selectionAdapter?.insert('نص', 'replaceSelection')
            expect(editor.getValue()).toBe('نص')
            editor.undo()
            expect(editor.getValue()).toBe('قديم')
            unregister()
            editor.toTextArea?.()
        } finally {
            if (rangePrototype && previousRect) {
                Object.defineProperty(rangePrototype, 'getBoundingClientRect', {
                    configurable: true,
                    value: previousRect,
                })
            }
            if (rangePrototype && previousRects) {
                Object.defineProperty(rangePrototype, 'getClientRects', {
                    configurable: true,
                    value: previousRects,
                })
            }
        }
    })
})
