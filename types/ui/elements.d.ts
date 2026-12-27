export declare function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K];
export declare function button(label: string, action: string, click: () => void, style?: string): HTMLButtonElement;
/** Reconstruct trusted Filament icon path geometry. Never inject raw SVG markup. */
export declare function icon(source?: string): SVGSVGElement;
export declare function errorCode(error: unknown, messages: Record<string, string>): string;
export declare function notify(label: string, undo?: () => void, caption?: string): void;
