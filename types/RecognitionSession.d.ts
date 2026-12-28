import type { SpeechEngine, VoiceOptions } from './types';
import type { AudioCapture } from './audio/AudioCapture';
type Phase = 'idle' | 'preparing' | 'ready' | 'listening' | 'paused' | 'processing' | 'done' | 'cancelled';
type Capture = Pick<AudioCapture, 'start' | 'stop' | 'cancel' | 'pause' | 'resume'>;
interface SessionHooks {
    state(phase: Phase): void;
    progress(loaded: number, total: number): void;
    partial(text: string): void;
    level(rms: number): void;
    time(seconds: number): void;
    error(error: unknown): void;
    final(text: string, originalText?: string): void;
}
/** A single recording. Its controller also invalidates stale decoding callbacks. */
export declare class RecognitionSession {
    private engine;
    private capture;
    private options;
    private hooks;
    private controller;
    private phase;
    private timer?;
    private since;
    private elapsed;
    private samples;
    reachedLimit: boolean;
    constructor(engine: SpeechEngine, capture: Capture, options: VoiceOptions, hooks: SessionHooks);
    private transition;
    start(): Promise<void>;
    pause(): void;
    resume(): void;
    stop(): Promise<void>;
    private fail;
    cancel(): Promise<void>;
}
export {};
