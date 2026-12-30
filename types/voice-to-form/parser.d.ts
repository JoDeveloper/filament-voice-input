export type VoiceField = {
    key: string;
    label: string;
    type: 'text' | 'decimal' | 'integer';
    aliases: {
        en: string[];
        ar: string[];
    };
    units: string[];
    id: string;
    path: string;
};
export type ParseIssueReason = 'empty' | 'duplicate' | 'invalid' | 'ambiguous';
export type ParseResult = {
    matches: Array<{
        key: string;
        value: string;
    }>;
    issues: Array<{
        key: string;
        reason: ParseIssueReason;
    }>;
};
/** Source offsets of the same labels used by the review parser, including attached Arabic conjunctions. */
export declare function fieldLabels(text: string, fields: VoiceField[]): {
    field: VoiceField | undefined;
    start: number;
    end: number;
}[];
/**
 * Parse a spoken command into configured form fields.
 *
 * This intentionally only understands fields supplied by the host. Unknown
 * words are left in text values and never become fields or actions.
 */
export declare function parseTranscript(text: string, fields: VoiceField[]): ParseResult;
/** Match a product name followed by a decimal price and an integer quantity. */
export declare function productValues(text: string, fields: NonNullable<ReturnType<typeof productFields>>): {
    name: string;
    price: string;
    quantity: string;
} | undefined;
/** Resolve only the conventional product-entry field triplet. */
export declare function productFields(fields: VoiceField[]): {
    name: VoiceField;
    price: VoiceField;
    quantity: VoiceField;
} | undefined;
