export type NumericReviewReason = 'digits' | 'date' | 'amount' | 'number-word' | 'identifier';
export interface NumericReviewResult {
    readonly requiresReview: boolean;
    readonly reasons: readonly NumericReviewReason[];
    readonly hasDigits: boolean;
    readonly hasDate: boolean;
    readonly hasAmount: boolean;
    readonly hasNumberWords: boolean;
    readonly hasIdentifier: boolean;
}
export declare class NumericReview {
    static analyze(raw: string, processed?: string): NumericReviewResult;
    static requiresReview(raw: string, processed?: string): boolean;
}
export default NumericReview;
