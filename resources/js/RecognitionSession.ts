import type { SpeechEngine, VoiceOptions } from './types'
import type { AudioCapture } from './audio/AudioCapture'

type Phase = 'idle' | 'preparing' | 'ready' | 'listening' | 'paused' | 'processing' | 'done' | 'cancelled'
type Capture = Pick<AudioCapture, 'start' | 'stop' | 'cancel' | 'pause' | 'resume'>
interface SessionHooks {
    state(phase: Phase): void
    progress(loaded: number, total: number): void
    partial(text: string): void
    level(rms: number): void
    time(seconds: number): void
    error(error: unknown): void
    final(text: string, originalText?: string): void
}

/** A single recording. Its controller also invalidates stale decoding callbacks. */
export class RecognitionSession {
    private controller = new AbortController()
    private phase: Phase = 'idle'
    private timer?: ReturnType<typeof setInterval>
    private since = 0
    private elapsed = 0
    private samples = 0
    reachedLimit = false

    constructor(
        private engine: SpeechEngine,
        private capture: Capture,
        private options: VoiceOptions,
        private hooks: SessionHooks,
    ) {}

    private transition(phase: Phase) {
        this.phase = phase
        this.hooks.state(phase)
    }

    async start() {
        if (this.phase !== 'idle') return
        const { signal } = this.controller
        const { engine, capture, options, hooks } = this
        this.transition('preparing')
        try {
            await engine.initialize({
                signal,
                cache: options.offline,
                arabicFieldHints: options.arabicFieldHints,
                onProgress: (n, total) => {
                    if (!signal.aborted) hooks.progress(n, total)
                },
                onPartial: (text) => {
                    if (!signal.aborted) hooks.partial(text)
                },
            })
            signal.throwIfAborted()
            await engine.loadModel(options.language)
            signal.throwIfAborted()
            this.transition('ready')
            await engine.start()
            signal.throwIfAborted()
            await capture.start({
                workletUrl: engine.workletUrl,
                signal,
                noiseSuppression: options.noiseSuppression,
                echoCancellation: options.echoCancellation,
                autoGainControl: options.autoGainControl,
                silenceTimeout: options.autoStopSilence,
                onSilence: () => {
                    void this.stop()
                },
                onError: (error) => {
                    void this.fail(error)
                },
                onLevel: hooks.level,
                onAudio: async (samples) => {
                    if (signal.aborted) return
                    const maximumSamples = Math.max(0, Math.floor(options.maxDuration * 16000))
                    const remaining = maximumSamples - this.samples
                    const count = Math.min(samples.length, Math.max(0, remaining))
                    if (count <= 0) {
                        this.reachedLimit = true
                        void this.stop()
                        return
                    }
                    this.samples += count
                    await engine.acceptAudio(count === samples.length ? samples : samples.slice(0, count))
                    if (this.samples >= maximumSamples || count < samples.length) {
                        this.reachedLimit = true
                        void this.stop()
                    }
                },
            })
            signal.throwIfAborted()
            this.since = performance.now()
            this.transition('listening')
            this.timer = setInterval(() => {
                if (this.phase !== 'listening') return
                const seconds = Math.floor((performance.now() - this.since + this.elapsed) / 1000)
                hooks.time(seconds)
                if (seconds >= options.maxDuration) {
                    this.reachedLimit = true
                    void this.stop()
                }
            }, 200)
            if (this.reachedLimit) void this.stop()
        } catch (error) {
            await this.fail(error)
        }
    }

    pause() {
        if (this.phase !== 'listening') return
        this.capture.pause()
        this.elapsed += performance.now() - this.since
        this.transition('paused')
    }

    resume() {
        if (this.phase !== 'paused') return
        this.capture.resume()
        this.since = performance.now()
        this.transition('listening')
    }

    async stop() {
        if (!['listening', 'paused'].includes(this.phase)) return
        clearInterval(this.timer)
        this.transition('processing')
        try {
            await this.capture.stop()
            this.controller.signal.throwIfAborted()
            const { text, originalText } = await this.engine.stop()
            this.controller.signal.throwIfAborted()
            if (!text.trim()) throw new Error('noSpeech')
            this.transition('done')
            if (originalText === undefined) this.hooks.final(text)
            else this.hooks.final(text, originalText)
        } catch (error) {
            await this.fail(error)
        }
    }

    private async fail(error: unknown) {
        if (this.controller.signal.aborted) return
        await this.cancel()
        this.hooks.error(error)
    }

    async cancel() {
        if (this.controller.signal.aborted) return
        this.controller.abort()
        clearInterval(this.timer)
        this.transition('cancelled')
        await Promise.allSettled([this.capture.cancel(), this.engine.cancel()])
    }
}
