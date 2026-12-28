import type { NumericReviewResult } from '../arabic/NumericReview.js';
export declare class EnglishNumericReview {
    static analyze(raw: string, processed?: string): NumericReviewResult;
    static requiresReview(raw: string, processed?: string): boolean;
}
export default EnglishNumericReview;
