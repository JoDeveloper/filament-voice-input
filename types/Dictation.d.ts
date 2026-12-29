import { type FieldAdapter } from './adapters/FieldAdapter';
import type { ModelManager } from './models/ModelManager';
import type { VoiceConfig, VoiceOptions } from './types';
export declare class Dictation {
    private config;
    private models;
    private session?;
    private dialog?;
    private engine?;
    private engineName?;
    private preparing?;
    private formFields?;
    private field?;
    private options?;
    private identity?;
    private idle?;
    private safety?;
    private committed;
    private closing;
    constructor(config: VoiceConfig, models: ModelManager);
    reset(): Promise<void>;
    /** Prepare the built-in model only. A user action still owns session and microphone startup. */
    preload(options: VoiceOptions, signal: AbortSignal): Promise<void>;
    private detachEngine;
    private release;
    private usesBilingualEngine;
    private valid;
    open(field: FieldAdapter, options: VoiceOptions, trigger?: HTMLButtonElement, diagnostic?: boolean): void;
    private record;
    private fail;
    private insert;
    interrupt(): void;
    close(cancelled?: boolean): Promise<void>;
}
