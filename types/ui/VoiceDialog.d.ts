import type { VoiceConfig, VoiceOptions, InsertMode } from '../types';
import type { FieldAdapter } from '../adapters/FieldAdapter';
interface Actions {
    cancel(): void;
    pause(): void;
    resume(): void;
    stop(): void;
    again(language: string): void;
    insert(text: string, mode: InsertMode): void;
}
/** The session UI stays in the form's layout, including inside Filament actions. */
export declare class VoiceDialog {
    private options;
    private actions;
    private trigger?;
    private root;
    private wrapper?;
    private mirror?;
    private stopButton?;
    private icons;
    private title;
    private network;
    private hint;
    private content;
    private controls;
    private warning;
    private language;
    private timer;
    private waveform;
    private progress;
    private download;
    private pauseButton;
    private messages;
    private controller;
    constructor(config: VoiceConfig, options: VoiceOptions, actions: Actions, field?: FieldAdapter, trigger?: HTMLButtonElement | undefined);
    private preserveDuringRefresh;
    get detached(): boolean | undefined;
    private control;
    private endPreview;
    private action;
    private screen;
    private languageLabel;
    choose(): void;
    preparing(): void;
    progressValue(loaded: number, total: number): void;
    ready(): void;
    recording(paused: boolean): void;
    processing(): void;
    time(seconds: number): void;
    preview(text: string): boolean;
    level(rms: number): void;
    warn(key: string): void;
    private formatNumber;
    review(text: string, raw: string, selected: boolean, limit: boolean, numericReview?: boolean, originalRecognition?: string): void;
    error(code: string): void;
    close(): void;
}
export {};
