type NumberKind = 'decimal' | 'integer';
/** Parse an entire non-negative amount, rejecting unknown words or mixed units. */
export declare function parseNumber(raw: string, kind: NumberKind): string | null;
export {};
