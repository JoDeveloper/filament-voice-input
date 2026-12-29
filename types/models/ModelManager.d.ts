/** Browser-side TinyASR model and runtime asset manager. */
export interface AssetDescriptor {
    file: string;
    bytes: number;
    sha256: string;
}
export interface ModelDescriptor {
    version: string;
    languages: string[];
    model: AssetDescriptor;
    vad: AssetDescriptor;
    lid?: AssetDescriptor;
}
export interface AssetManifest {
    revision?: string;
    models: Record<string, ModelDescriptor>;
    assets?: Record<string, AssetDescriptor>;
}
/** The parts of the public VoiceConfig used by this layer. */
export interface VoiceModelConfig {
    baseUrl: string;
    manifest: AssetManifest;
    language?: string;
    cacheName?: string;
}
export interface ResolvedModel {
    id: string;
    language: string;
    model: ModelDescriptor;
}
export interface LoadOptions {
    cache?: boolean;
    signal?: AbortSignal;
    onProgress?: (loaded: number, total: number, file?: string) => void;
    force?: boolean;
}
export type ModelStatus = 'ready' | 'missing' | 'corrupted' | 'outdated' | 'unsupported';
export interface ModelCheck {
    status: ModelStatus;
    bytes: number;
    version?: string;
}
export declare class VoiceModelError extends Error {
    readonly code: string;
    readonly cause?: unknown;
    constructor(code: string, message: string, cause?: unknown);
}
type LoadedAssets = Record<'wasm' | 'worker' | 'worklet' | 'model' | 'vad', ArrayBuffer> & {
    lid?: ArrayBuffer;
};
/**
 * Downloads and verifies TinyASR model bundles. Duplicate callers share an
 * in-flight operation per model/version while different language bundles can
 * be installed concurrently. Cache Storage is optional. If it is unavailable,
 * `cache: false` still permits recognition. Model files remain compressed
 * because TinyASR's worker owns decompression.
 */
export declare class ModelManager {
    private readonly config;
    private readonly inflight;
    private readonly root;
    private readonly cachePrefix;
    constructor(config: VoiceModelConfig);
    resolve(language?: string): ResolvedModel;
    load(language?: string, options?: LoadOptions): Promise<LoadedAssets>;
    private notifyProgress;
    private finishInflight;
    private subscribeInflight;
    check(language?: string): Promise<ModelCheck>;
    remove(language?: string): Promise<void>;
    /**
     * Remove cached models. Passing a language scopes the operation to that
     * model, which lets the diagnostics screen switch languages without
     * evicting a sibling model the user explicitly installed. The no-argument
     * form remains the deliberate "clear all voice cache" operation.
     */
    clear(language?: string): Promise<void>;
    private loadResolved;
    private entries;
    private download;
    private verify;
    private storeAtomically;
    private openCache;
    private cacheName;
    private markerUrl;
    private modelUrl;
    private assetUrl;
    private normaliseBaseUrl;
    private locationBase;
    private assertOrigin;
    private safeDescriptor;
    private cacheAvailable;
    private cacheStorageError;
    private readMarker;
    private parseMarker;
    private hasAnyEntry;
    private cachedBytes;
    private markerMatches;
    private hasOlderCache;
    private deleteMatchingCaches;
    /** Remove only complete, older caches owned by this model namespace. */
    private pruneOlderCaches;
    private throwIfAborted;
}
export declare function sha256(data: ArrayBuffer): Promise<string>;
export {};
