import type { ModelManager } from './models/ModelManager';
import { type FieldAdapter } from './adapters/FieldAdapter';
import { adaptTiptap, adaptCodeMirror } from './adapters/Editors';
import type { InsertMode, SpeechEngine, VoiceOptions } from './types';
type EngineFactory = (manager: ModelManager) => SpeechEngine;
type FieldFactory = (element: HTMLElement) => FieldAdapter | null;
type Processor = (text: string, options: Readonly<VoiceOptions>) => string;
type Inserter = (field: FieldAdapter, text: string, mode: InsertMode) => () => void;
type ErrorHandler = (code: string, field: HTMLElement) => void;
export type AttachOptions = Partial<VoiceOptions> & {
    adapter?: string;
};
/** Mount on a public editor root, a search input, or an unformatted plain-text control. */
declare function attach(element: HTMLElement, options?: AttachOptions): () => void;
export declare const defaultEngine: EngineFactory;
export declare const extensions: {
    attach: typeof attach;
    editors: {
        tiptap: typeof adaptTiptap;
        codemirror: typeof adaptCodeMirror;
        registerTiptapEditor: typeof import("./adapters/Editors").registerTiptapEditor;
        registerCodeMirrorEditor: typeof import("./adapters/Editors").registerCodeMirrorEditor;
        unregisterEditor: typeof import("./adapters/Editors").unregisterEditor;
    };
    engines: Map<string, EngineFactory>;
    fields: Map<string, FieldFactory>;
    processors: Set<Processor>;
    strategies: Map<string, Inserter>;
    errors: Set<ErrorHandler>;
};
export declare function emit(element: HTMLElement, name: string, detail?: Record<string, unknown>): void;
export {};
