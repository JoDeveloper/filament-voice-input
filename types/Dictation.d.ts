import type { FieldAdapter } from './adapters/FieldAdapter';
import type { ModelManager } from './models/ModelManager';
import type { VoiceConfig, VoiceOptions } from './types';
export declare class Dictation {
    private config;
    private models;
    private session?;
    private dialog?;
    private engine?;
    private engineName?;
    private field?;
    private options?;
    private identity?;
    private idle?;
    private safety?;
    private committed;
    private closing;
    constructor(config: VoiceConfig, models: ModelManager);
    reset(): Promise<void>;
    private release;
    private key;
    private valid;
    open(field: FieldAdapter, options: VoiceOptions): void;
    private record;
    private fail;
    private insert;
    interrupt(): void;
    close(cancelled?: boolean): Promise<void>;
}
