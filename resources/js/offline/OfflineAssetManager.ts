import { ModelManager } from '../models/ModelManager'
import type { VoiceModelConfig, LoadOptions, ModelCheck, ResolvedModel } from '../models/ModelManager'

/**
 * Semantic alias used by the UI and diagnostics. ModelManager owns the cache
 * and integrity implementation so every entry point has identical behaviour.
 */
export class OfflineAssetManager extends ModelManager {
    constructor(config: VoiceModelConfig) {
        super(config)
    }

    async install(language = 'ar', options: LoadOptions = {}) {
        return this.load(language, { ...options, cache: true })
    }

    async status(language = 'ar'): Promise<ModelCheck> {
        return this.check(language)
    }

    model(language = 'ar'): ResolvedModel {
        return this.resolve(language)
    }
}

export { ModelManager }
export type { VoiceModelConfig, LoadOptions, ModelCheck, ResolvedModel }
