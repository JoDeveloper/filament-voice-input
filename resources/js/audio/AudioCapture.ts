import { VoiceActivityDetector } from './VoiceActivityDetector'

export type AudioCaptureState = 'idle' | 'starting' | 'recording' | 'paused' | 'stopping'

export type AudioCaptureErrorCode =
    | 'aborted'
    | 'insecureContext'
    | 'unsupported'
    | 'permissionDenied'
    | 'microphoneUnavailable'
    | 'microphoneInUse'
    | 'workletUnavailable'
    | 'audioBackpressure'
    | 'deviceDisconnected'
    | 'captureFailed'

export class AudioCaptureError extends Error {
    readonly code: AudioCaptureErrorCode
    readonly cause?: unknown

    constructor(code: AudioCaptureErrorCode, message: string, cause?: unknown) {
        super(message)
        this.name = 'AudioCaptureError'
        this.code = code
        this.cause = cause
    }
}

export interface AudioCaptureOptions {
    workletUrl: string
    signal: AbortSignal
    onAudio: (samples: Float32Array) => Promise<void>
    onLevel: (rms: number) => void
    onError: (error: Error) => void
    noiseSuppression: boolean
    echoCancellation: boolean
    autoGainControl: boolean
    silenceTimeout: number
    onSilence: () => void
}

interface AudioMessage {
    type: 'audio'
    samples: Float32Array | ArrayBuffer
    rms?: number
}

interface StoppedMessage {
    type: 'stopped' | 'cancelled'
}

type CaptureMessage = AudioMessage | StoppedMessage | { type: string }

const MAX_QUEUE = 32
const STOP_ACK_TIMEOUT_MS = 500

/** Owns the microphone and worklet lifecycle for one browser-tab session. */
export class AudioCapture {
    private state: AudioCaptureState = 'idle'
    private options?: AudioCaptureOptions
    private stream?: MediaStream
    private context?: AudioContext
    private source?: MediaStreamAudioSourceNode
    private worklet?: AudioWorkletNode
    private sink?: GainNode
    private queue: Float32Array[] = []
    private processingTask?: Promise<void>
    private cleanupTask?: Promise<void>
    private stoppedResolver?: () => void
    private vad?: VoiceActivityDetector
    private silenceNotified = false
    private overflowNotified = false
    private discarding = false
    private generation = 0
    private abortSignal?: AbortSignal
    private abortHandler?: () => void

    get status(): AudioCaptureState {
        return this.state
    }

    get queuedChunks(): number {
        return this.queue.length
    }

    async start(options: AudioCaptureOptions): Promise<void> {
        if (this.state !== 'idle')
            throw new AudioCaptureError('captureFailed', 'An audio session is already active.')
        if (options.signal.aborted) throw new AudioCaptureError('aborted', 'Audio capture was cancelled.')
        this.state = 'starting'
        this.options = options
        this.vad = new VoiceActivityDetector({ silenceTimeout: options.silenceTimeout })
        this.discarding = false
        const generation = ++this.generation
        const abortHandler = () => {
            if (generation === this.generation && !this.isIdle()) void this.cancel()
        }
        this.abortSignal = options.signal
        this.abortHandler = abortHandler
        options.signal.addEventListener('abort', abortHandler, { once: true })

        try {
            this.assertSupported()
            if (this.isInsecureContext())
                throw new AudioCaptureError('insecureContext', 'Microphone access requires a secure context.')

            const media = await navigator.mediaDevices.getUserMedia({
                audio: {
                    channelCount: 1,
                    noiseSuppression: options.noiseSuppression,
                    echoCancellation: options.echoCancellation,
                    autoGainControl: options.autoGainControl,
                },
            })
            // Permission prompts resolve asynchronously. If the user cancels
            // while that prompt is open, the late stream still owns a live
            // track and must be stopped even though this session was cleaned
            // up already.
            if (options.signal.aborted || generation !== this.generation || this.isIdle()) {
                for (const track of media.getTracks()) track.stop()
                throw new AudioCaptureError('aborted', 'Audio capture was cancelled.')
            }
            this.stream = media
            for (const track of media.getAudioTracks())
                track.addEventListener('ended', () => this.handleTrackEnded(generation), { once: true })

            this.context = new AudioContext({ latencyHint: 'interactive' })
            if (!this.context.audioWorklet)
                throw new AudioCaptureError('workletUnavailable', 'AudioWorklet is unavailable in this browser.')
            await this.context.audioWorklet.addModule(options.workletUrl)
            this.throwIfNotCurrent(options.signal, generation)

            this.worklet = new AudioWorkletNode(this.context, 'filament-voice-input', {
                numberOfInputs: 1,
                numberOfOutputs: 1,
                outputChannelCount: [1],
                processorOptions: { targetSampleRate: 16_000, chunkSize: 640 },
            })
            this.worklet.onprocessorerror = () => this.handleProcessorError(generation)
            this.sink = this.context.createGain()
            this.sink.gain.value = 0
            this.source = this.context.createMediaStreamSource(media)
            this.worklet.port.onmessage = (event) => this.handleMessage(event.data as CaptureMessage, generation)
            this.source.connect(this.worklet)
            this.worklet.connect(this.sink)
            this.sink.connect(this.context.destination)
            this.worklet.port.postMessage({ type: 'configure', targetSampleRate: 16_000, chunkSize: 640 })
            this.context.onstatechange = () => this.handleContextStateChange(generation)
            if (this.context.state === 'suspended') await this.context.resume()
            this.throwIfNotCurrent(options.signal, generation)

            this.silenceNotified = false
            this.overflowNotified = false
            this.discarding = false
            this.state = 'recording'
        } catch (error) {
            const captureError = this.toCaptureError(error)
            await this.cancel()
            if (captureError.code !== 'aborted') {
                try {
                    options.onError(captureError)
                } catch {
                    /* application error handlers must not break cleanup */
                }
            }
            throw captureError
        }
    }

    pause(): void {
        if (this.state !== 'recording') return
        this.state = 'paused'
        this.worklet?.port.postMessage({ type: 'pause' })
    }

    resume(): void {
        if (this.state !== 'paused') return
        this.state = 'recording'
        this.worklet?.port.postMessage({ type: 'resume' })
    }

    async stop(): Promise<void> {
        if (this.state === 'idle') return
        await this.finalize(false)
    }

    async cancel(): Promise<void> {
        if (this.state === 'idle') return
        await this.finalize(true)
    }

    private async finalize(discard: boolean): Promise<void> {
        if (this.cleanupTask) return this.cleanupTask
        this.state = 'stopping'
        this.cleanupTask = this.performFinalize(discard)
        try {
            await this.cleanupTask
        } finally {
            this.cleanupTask = undefined
        }
    }

    private async performFinalize(discard: boolean): Promise<void> {
        const worklet = this.worklet
        this.discarding = discard
        if (worklet && !discard) {
            const stopped = new Promise<void>((resolve) => {
                this.stoppedResolver = resolve
            })
            worklet.port.postMessage({ type: 'stop' })
            this.stopTracks()
            await Promise.race([stopped, new Promise<void>((resolve) => setTimeout(resolve, STOP_ACK_TIMEOUT_MS))])
            this.stoppedResolver = undefined
        } else {
            worklet?.port.postMessage({ type: 'cancel' })
            this.stopTracks()
        }

        if (discard) this.queue = []
        else await this.drainQueue()
        await this.teardown()
        this.state = 'idle'
        this.options = undefined
        if (this.abortSignal && this.abortHandler)
            this.abortSignal.removeEventListener('abort', this.abortHandler)
        this.abortSignal = undefined
        this.abortHandler = undefined
        this.generation++
        this.vad = undefined
        this.silenceNotified = false
        this.discarding = false
    }

    private async teardown(): Promise<void> {
        const worklet = this.worklet
        this.worklet = undefined
        this.source?.disconnect()
        this.sink?.disconnect()
        worklet?.disconnect()
        if (worklet) {
            worklet.port.onmessage = null
            worklet.onprocessorerror = null
        }
        this.source = undefined
        this.sink = undefined
        if (this.context) {
            const context = this.context
            this.context = undefined
            context.onstatechange = null
            try {
                await context.close()
            } catch {
                /* already closed */
            }
        }
        this.stream = undefined
        this.queue = []
    }

    private handleMessage(message: CaptureMessage, generation: number): void {
        if (generation !== this.generation || this.state === 'idle' || this.discarding) return
        if (message.type === 'stopped' || message.type === 'cancelled') {
            this.stoppedResolver?.()
            return
        }
        if (message.type !== 'audio' || !('samples' in message)) return

        const samples =
            message.samples instanceof Float32Array
                ? new Float32Array(message.samples)
                : new Float32Array(message.samples)
        if (this.queue.length >= MAX_QUEUE) {
            if (!this.overflowNotified) {
                this.overflowNotified = true
                this.notifyError(
                    new AudioCaptureError(
                        'audioBackpressure',
                        'Audio processing could not keep up with the microphone.',
                    ),
                )
                void this.cancel()
            }
            return
        }
        this.queue.push(samples)
        const rms = typeof message.rms === 'number' ? message.rms : this.calculateRms(samples)
        const duration = samples.length / 16_000
        const activity = this.vad?.update(rms, duration)
        try {
            this.options?.onLevel(activity?.rms ?? rms)
        } catch (error) {
            this.notifyError(this.toCaptureError(error))
        }
        if (activity?.timedOut && !this.silenceNotified) {
            this.silenceNotified = true
            try {
                this.options?.onSilence()
            } catch (error) {
                this.notifyError(this.toCaptureError(error))
            }
        }
        void this.processQueue()
    }

    private processQueue(): Promise<void> {
        if (this.processingTask) return this.processingTask
        const task = this.processQueueContents()
        this.processingTask = task
        void task.then(
            () => this.finishProcessing(task),
            (error) => {
                this.queue = []
                this.notifyError(this.toCaptureError(error))
                this.finishProcessing(task)
            },
        )
        return task
    }

    private async processQueueContents(): Promise<void> {
        while (this.queue.length > 0 && this.state !== 'idle' && !this.discarding) {
            const samples = this.queue.shift()!
            try {
                await this.options?.onAudio(samples)
            } catch (error) {
                const captureError = this.toCaptureError(error)
                this.queue = []
                this.notifyError(captureError)
                void this.cancel()
                break
            }
        }
    }

    private finishProcessing(task: Promise<void>): void {
        if (this.processingTask === task) {
            this.processingTask = undefined
        }
    }

    private async drainQueue(): Promise<void> {
        while (!this.discarding && (this.queue.length > 0 || this.processingTask)) {
            await (this.processingTask ?? this.processQueue())
        }
    }

    private stopTracks(): void {
        for (const track of this.stream?.getTracks() ?? []) {
            track.onended = null
            track.stop()
        }
    }

    private handleTrackEnded(generation: number): void {
        if (generation !== this.generation || this.state === 'idle' || this.state === 'stopping') return
        const error = new AudioCaptureError('deviceDisconnected', 'The microphone was disconnected.')
        this.notifyError(error)
        void this.cancel()
    }

    private handleProcessorError(generation: number): void {
        if (generation !== this.generation || this.state === 'idle' || this.state === 'stopping') return
        this.notifyError(new AudioCaptureError('captureFailed', 'Local audio processing stopped unexpectedly.'))
        void this.cancel()
    }

    private handleContextStateChange(generation: number): void {
        if (generation !== this.generation || (this.state !== 'recording' && this.state !== 'paused')) return
        const contextState = String(this.context?.state ?? '')
        if (contextState === 'suspended' || contextState === 'interrupted') {
            this.notifyError(new AudioCaptureError('captureFailed', 'Local audio processing was suspended.'))
            void this.cancel()
        }
    }

    private notifyError(error: Error): void {
        try {
            this.options?.onError(error)
        } catch {
            /* application error handlers must not break cleanup */
        }
    }

    private assertSupported(): void {
        if (
            typeof navigator === 'undefined' ||
            !navigator.mediaDevices?.getUserMedia ||
            typeof AudioContext === 'undefined' ||
            typeof AudioWorkletNode === 'undefined'
        ) {
            throw new AudioCaptureError('unsupported', 'This browser does not support local microphone capture.')
        }
    }

    private isInsecureContext(): boolean {
        return typeof window !== 'undefined' && window.isSecureContext === false
    }

    private isIdle(): boolean {
        return this.state === 'idle'
    }

    private throwIfNotCurrent(signal: AbortSignal, generation: number): void {
        if (signal.aborted || generation !== this.generation || this.isIdle()) {
            throw new AudioCaptureError('aborted', 'Audio capture was cancelled.')
        }
    }

    private toCaptureError(error: unknown): AudioCaptureError {
        if (error instanceof AudioCaptureError) return error
        const name =
            typeof error === 'object' && error !== null && 'name' in error
                ? String((error as { name: unknown }).name)
                : ''
        const message = error instanceof Error ? error.message : 'Unable to start local audio capture.'
        if (name === 'NotAllowedError' || name === 'SecurityError')
            return new AudioCaptureError('permissionDenied', 'Microphone permission was denied.', error)
        if (name === 'NotFoundError' || name === 'DevicesNotFoundError')
            return new AudioCaptureError('microphoneUnavailable', 'No microphone is available.', error)
        if (name === 'NotReadableError' || name === 'TrackStartError')
            return new AudioCaptureError('microphoneInUse', 'The microphone is already in use.', error)
        if (name === 'AbortError') return new AudioCaptureError('aborted', 'Audio capture was cancelled.', error)
        if (/worklet/i.test(message)) return new AudioCaptureError('workletUnavailable', message, error)
        return new AudioCaptureError('captureFailed', message, error)
    }

    private calculateRms(samples: Float32Array): number {
        let sum = 0
        for (const sample of samples) sum += sample * sample
        return samples.length === 0 ? 0 : Math.sqrt(sum / samples.length)
    }
}
