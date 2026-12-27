import type { FieldAdapter } from './FieldAdapter';
/**
 * The small, public part of a Tiptap `Editor` used by this adapter.
 *
 * A host application supplies the instance explicitly. The package does not
 * inspect Alpine component internals or walk Filament's private editor state.
 */
export interface TiptapEditorLike {
    state: {
        doc: {
            content: {
                size: number;
            };
        };
        selection: {
            from: number;
            to: number;
        };
        schema: {
            text(value: string): unknown;
        };
    };
    commands: {
        insertContentAt(range: {
            from: number;
            to: number;
        }, content: unknown): boolean;
        undo?(): boolean;
    };
    getText(options?: {
        blockSeparator?: string;
    }): string;
    getJSON?(): unknown;
    isDestroyed?: boolean;
    isEditable?: boolean;
}
export interface CodeMirrorPosition {
    line: number;
    ch: number;
}
/** Public CodeMirror 5 methods used by EasyMDE's `codemirror` property. */
export interface CodeMirrorEditorLike {
    getValue(): string;
    listSelections?(): Array<{
        anchor: CodeMirrorPosition;
        head: CodeMirrorPosition;
    }>;
    getCursor?(which?: 'anchor' | 'head' | 'from' | 'to' | 'start' | 'end'): CodeMirrorPosition;
    indexFromPos?(position: CodeMirrorPosition): number;
    posFromIndex?(index: number): CodeMirrorPosition;
    replaceRange(value: string, from: CodeMirrorPosition, to?: CodeMirrorPosition, origin?: string): void;
    getOption?(name: string): unknown;
    undo?(): void;
    isClean?(): boolean;
}
/** EasyMDE exposes its CodeMirror 5 instance through this documented property. */
export interface EasyMdeEditorLike {
    codemirror: CodeMirrorEditorLike;
}
export type RegisteredEditor = {
    kind: 'tiptap';
    editor: TiptapEditorLike;
} | {
    kind: 'codemirror';
    editor: CodeMirrorEditorLike;
};
export declare function registerTiptapEditor(element: HTMLElement, editor: TiptapEditorLike): () => void;
export declare function registerCodeMirrorEditor(element: HTMLElement, editor: CodeMirrorEditorLike | EasyMdeEditorLike): () => void;
export declare function unregisterEditor(element: HTMLElement, editor?: object): void;
export declare function getRegisteredEditor(element: HTMLElement): RegisteredEditor | undefined;
export declare function adaptTiptap(element: HTMLElement): FieldAdapter | null;
export declare function adaptCodeMirror(element: HTMLElement): FieldAdapter | null;
export declare const editorAdapters: {
    tiptap: typeof adaptTiptap;
    codemirror: typeof adaptCodeMirror;
    registerTiptapEditor: typeof registerTiptapEditor;
    registerCodeMirrorEditor: typeof registerCodeMirrorEditor;
    unregisterEditor: typeof unregisterEditor;
};
