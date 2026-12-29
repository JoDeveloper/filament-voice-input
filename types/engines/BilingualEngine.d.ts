import { type ModelManager } from '../models/ModelManager';
import type { EngineOptions, SpeechEngine } from '../types';
import { type Language } from '../voice-to-form/bilingual';
import { type VoiceField } from '../voice-to-form/parser';
/** Both workers receive the same microphone frames. Only short field spans are decoded again. */
export declare class BilingualEngine implements SpeechEngine {
    private readonly engines;
    private active;
    private preferred;
    private signal?;
    private audio?;
    private length;
    private padding;
    private heardSpeech;
    private onPartial?;
    private preview?;
    maxDuration: number;
    fields: VoiceField[];
    constructor(models: ModelManager);
    get workletUrl(): string;
    get recordingLanguages(): Language[];
    initialize(options: EngineOptions): Promise<void>;
    loadModel(language: string): Promise<void>;
    start(): Promise<void>;
    acceptAudio(samples: Float32Array): Promise<void>;
    private maximumSamples;
    private ensureAudioCapacity;
    private combine;
    stop(): Promise<{
        text: string;
        originalText?: string;
    }>;
    private closePreview;
    private clearAudio;
    cancel(): Promise<void>;
    dispose(): Promise<void>;
}
