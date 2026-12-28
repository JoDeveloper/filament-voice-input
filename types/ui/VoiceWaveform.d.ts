/**
 * A small level meter for an active local recording.
 *
 * The bars contain a short history of measured microphone levels. CSS eases
 * each update, while this class only schedules a frame when a real level
 * arrives. There is no background animation that could suggest audio when
 * the microphone is quiet or unavailable.
 */
export declare class VoiceWaveform {
    readonly element: HTMLDivElement;
    private readonly bars;
    private readonly levels;
    private smoothedLevel;
    private active;
    private reducedMotion;
    private frame;
    private frameUsesTimeout;
    private readonly onVisibilityChange;
    constructor();
    start(): void;
    /** Add one measured RMS value from the microphone worklet. */
    level(rms: number): void;
    stop(): void;
    dispose(): void;
    private resetLevels;
    private scheduleRender;
    private cancelFrame;
    private render;
}
