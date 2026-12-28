/** Conservative, local Arabic post-processing. */
export interface VoiceDictionary {
    [recognized: string]: string;
}
import type { VoiceOptions as PackageVoiceOptions } from '../types.js';
export interface VoiceOptions extends Partial<PackageVoiceOptions> {
    autoPunctuation?: boolean;
    normalizeArabic?: boolean;
    normalizeNumbers?: boolean;
    voiceCommands?: boolean;
    dictionary?: VoiceDictionary;
    commandPrefix?: string;
}
export declare class ArabicTextProcessor {
    static process(text: string, options?: VoiceOptions): string;
    static readonly spokenPunctuation: {
        [x: string]: string;
    };
}
export default ArabicTextProcessor;
