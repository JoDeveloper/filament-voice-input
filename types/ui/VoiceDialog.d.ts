import type { VoiceConfig, VoiceOptions, InsertMode } from '../types';
interface Actions {
    cancel(): void;
    pause(): void;
    resume(): void;
    stop(): void;
    again(language: string): void;
    insert(text: string, mode: InsertMode): void;
}
export declare class VoiceDialog {
    private options;
    private actions;
    private root;
    private title;
    private network;
    private hint;
    private content;
    private controls;
    private warning;
    private language;
    private timer;
    private waveform;
    private partial;
    private progress;
    private download;
    private pauseButton;
    private levels;
    private amplitudes;
    private messages;
    private controller;
    constructor(config: VoiceConfig, options: VoiceOptions, actions: Actions);
    private action;
    private screen;
    choose(): void;
    preparing(): void;
    progressValue(loaded: number, total: number): void;
    ready(): void;
    recording(paused: boolean): void;
    processing(): void;
    time(seconds: number): void;
    preview(text: string): void;
    level(rms: number): void;
    warn(key: string): void;
    private formatNumber;
    review(text: string, raw: string, selected: boolean, limit: boolean, numericReview?: boolean, originalRecognition?: string): void;
    error(code: string): void;
    close(): void;
}
export {};
