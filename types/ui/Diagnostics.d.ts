import type { VoiceConfig, Model } from '../types';
type ModelCheck = {
    status: 'ready' | 'missing' | 'corrupted' | 'outdated' | 'unsupported';
    bytes: number;
    version?: string;
};
/**
 * The part of ModelManager used by the diagnostics screen. Keeping this
 * structural makes the screen usable with an application supplied manager
 * while retaining strict checks for the package manager implementation.
 */
export interface ModelManager {
    check(language: string): Promise<ModelCheck>;
    resolve(language: string): {
        id: string;
        language: string;
        model: Model;
    };
    load(language: string, options: {
        cache: boolean;
        signal: AbortSignal;
        onProgress: (loaded: number, total: number) => void;
        force?: boolean;
    }): Promise<Record<string, ArrayBuffer>>;
    remove(language: string): Promise<void>;
    clear(language?: string): Promise<void>;
}
/**
 * Mount the diagnostics panel into an empty `data-voice-diagnostics` element.
 * The screen never requests microphone access or downloads a model during
 * mounting. Both actions require a deliberate button press.
 */
export declare function diagnostics(element: HTMLElement, config: VoiceConfig, manager: ModelManager, signal: AbortSignal, start: (language?: string) => void, reset: () => Promise<void>): void;
/** Refresh a mounted diagnostics panel after model/cache work outside the UI. */
export declare function refreshDiagnostics(element: HTMLElement): Promise<void>;
export {};
