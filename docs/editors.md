# Rich editor adapters

The default `voiceInput()` integration intentionally supports `TextInput` and
`Textarea`. Rich editors own HTML or structured JSON state, so the package does
not discover or mutate their private Alpine, Livewire, or editor internals.

The browser adapter module offers two explicit integrations:

- `registerTiptapEditor(element, editor)` for a public Tiptap `Editor` instance.
- `registerCodeMirrorEditor(element, editor)` for a public CodeMirror 5 editor
  or an EasyMDE instance whose documented `codemirror` property is that editor.

Both functions return an unregister callback. Registration is per DOM element,
uses a `WeakMap`, and must be repeated when a Livewire editor is replaced. The
package never searches for `_editor`, Alpine component internals, a Livewire
private property, or the editor's backing JSON value.

## Tiptap

Register the Tiptap instance from the host integration after the editor has
mounted:

```ts
const voice = window.FilamentVoiceInput!
const unregister = voice.editors.registerTiptapEditor(editorElement, tiptapEditor)
const detach = voice.attach(editorElement, { adapter: 'tiptap' })
// On unmount, call detach() then unregister().
```

The instance must expose Tiptap's public `state`, `getText()`, `getJSON()`,
`state.schema.text()`, and `commands.insertContentAt()` APIs. The adapter inserts
a schema text node, which keeps recognized text plain and avoids interpreting a
recognized `<tag>` as HTML. It captures the selection and a JSON fingerprint
when recording starts. If the document or its formatting changes before review,
insertion is rejected with `changed`.

Undo calls the editor's public `commands.undo()` only while the document still
has the fingerprint created by the voice insertion. The adapter never calls
`setContent()`, restores HTML, replaces JSON, or performs a raw `innerHTML`
assignment.

## MarkdownEditor and EasyMDE

Filament's Markdown editor uses EasyMDE and CodeMirror. The host should pass the
public EasyMDE instance, or its public `codemirror` object:

```ts
const voice = window.FilamentVoiceInput!
const unregister = voice.editors.registerCodeMirrorEditor(markdownElement, easyMde)
const detach = voice.attach(markdownElement, { adapter: 'codemirror' })
// On unmount, call detach() then unregister().
```

The adapter uses CodeMirror's public `getValue`, `listSelections`, `replaceRange`
and `undo` methods. It inserts plain Markdown text and keeps the editor's
history. It rejects read-only instances, multiple selections, and a changed
value. It never calls EasyMDE's private DOM fields and never serializes editor
state into a different format.

## Connecting an adapter to the field trigger

The prebuilt JavaScript registers both factories. Vitest exercises Tiptap 3 and CodeMirror 5 directly, including escaping, formatting, selection and undo. The application must supply the publicly accessible instance after mount and clean up both callbacks on unmount. Never bind the plain DOM adapter to a hidden editor input. Test any custom schema, Markdown rendering and history extensions separately.

The field element passed to the factory must be the same element used during
registration. The current package distribution does not automatically activate
these adapters for `RichEditor` or `MarkdownEditor` because the editor instance
is application-owned and its mount lifecycle differs between Filament majors.

## Limitations

These adapters are opt-in. They do not provide speech-to-markup conversion,
toolbar commands, formatting inference, or automatic discovery of editor
instances. RichEditor implementations that do not expose a public Tiptap
instance should remain voice-disabled. This keeps normal editor state intact
and leaves the host application in control of lifecycle, permissions, and
editor version compatibility.
