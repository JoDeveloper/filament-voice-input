/** Conservative, local English post-processing. */
import type { LanguageTextProcessorOptions } from '../languages/types.js';
export declare class EnglishTextProcessor {
    static process(text: string, options?: LanguageTextProcessorOptions): string;
    static readonly spokenPunctuation: {
        [x: string]: string;
    };
}
export default EnglishTextProcessor;
