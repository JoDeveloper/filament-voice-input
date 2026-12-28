export type InsertMode = 'append' | 'prepend' | 'cursor' | 'replace' | 'replaceSelection' | 'newLine';
export interface FieldAdapter {
    readonly element: HTMLElement;
    readonly value: string;
    readonly hasSelection: boolean;
    /** A non-mutating preview of the adapter's insertion semantics, when available. */
    preview?(text: string, mode: InsertMode): PreviewParts;
    valid(): boolean;
    insert(text: string, mode: InsertMode): () => void;
}
export interface PreviewParts {
    before: string;
    draft: string;
    after: string;
}
/**
 * Identity captured when a recording starts. The element reference is part of
 * the identity because a Livewire morph may replace an element with another
 * element that has the same value and attributes.
 */
export interface FieldIdentity {
    readonly element: HTMLElement;
    readonly key: string;
}
/** Return stable DOM metadata used to distinguish a re-bound Livewire field. */
export declare function fieldIdentityKey(element: HTMLElement): string;
export declare function captureFieldIdentity(element: HTMLElement): FieldIdentity;
export declare function isSameFieldIdentity(element: HTMLElement, identity: FieldIdentity): boolean;
export declare function isSensitiveField(element: HTMLElement): boolean;
export declare function isEligibleTextField(element: HTMLElement): boolean;
export declare function adapt(element: HTMLElement | null): FieldAdapter | null;
export default adapt;
