/**
 * Finds explicit Arabic cardinal numbers for review and benchmark reporting.
 *
 * This module deliberately does not rewrite a transcript. It returns source
 * spans and a western-digit value so callers can ask for confirmation before
 * inserting or normalising a value. Ambiguous phrases, machine-readable
 * fragments and malformed number sequences are left out.
 */
export interface SpokenNumberMatch {
    readonly start: number;
    readonly end: number;
    readonly raw: string;
    readonly digits: string;
}
export declare function isSpokenNumberWord(raw: string): boolean;
/** UTF-16 offsets are into the original input. Exclusions mask equal lengths. */
export declare function spokenNumbers(text: string): SpokenNumberMatch[];
