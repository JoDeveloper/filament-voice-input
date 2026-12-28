import type { VoiceOptions } from '../types';
import type { FieldAdapter } from '../adapters/FieldAdapter';
/** Paint provisional speech over a native field without dispatching input or changing Livewire state. */
export declare class LivePreview {
    private field;
    private options;
    private partial;
    readonly element: HTMLDivElement;
    private before;
    private after;
    private caret;
    private host?;
    private originalParent?;
    private nextSibling?;
    private resize?;
    private mounted;
    constructor(field: FieldAdapter, options: VoiceOptions, partial: HTMLDivElement);
    mount(): this;
    update(text: string): void;
    unmount(): void;
    private layout;
    private syncScroll;
    private followCaret;
}
