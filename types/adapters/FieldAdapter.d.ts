export type InsertMode = 'append' | 'prepend' | 'cursor' | 'replace' | 'replaceSelection' | 'newLine';
export interface FieldAdapter {
    readonly element: HTMLElement;
    readonly value: string;
    readonly hasSelection: boolean;
    valid(): boolean;
    insert(text: string, mode: InsertMode): () => void;
}
export declare function isSensitiveField(element: HTMLElement): boolean;
export declare function isEligibleTextField(element: HTMLElement): boolean;
export declare function adapt(element: HTMLElement | null): FieldAdapter | null;
export default adapt;
