import { ModelManager } from '../models/ModelManager';
import type { VoiceModelConfig, LoadOptions, ModelCheck, ResolvedModel } from '../models/ModelManager';
/**
 * Semantic alias used by the UI and diagnostics. ModelManager owns the cache
 * and integrity implementation so every entry point has identical behaviour.
 */
export declare class OfflineAssetManager extends ModelManager {
    constructor(config: VoiceModelConfig);
    install(language?: string, options?: LoadOptions): Promise<{
        worklet: ArrayBuffer;
        wasm: ArrayBuffer;
        worker: ArrayBuffer;
        model: ArrayBuffer;
        vad: ArrayBuffer;
    }>;
    status(language?: string): Promise<ModelCheck>;
    model(language?: string): ResolvedModel;
}
export { ModelManager };
export type { VoiceModelConfig, LoadOptions, ModelCheck, ResolvedModel };
