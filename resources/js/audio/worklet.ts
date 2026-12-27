import { AudioResampler } from './AudioResampler'

// TypeScript's DOM library does not expose the worklet global scope in every
// supported compiler version. These declarations describe the small portion
// of that global API used by this processor and disappear from the bundle.
declare const sampleRate: number
declare abstract class AudioWorkletProcessor {
    readonly port: MessagePort
    constructor(options?: AudioWorkletNodeOptions)
    abstract process(
        inputs: Float32Array[][],
        outputs: Float32Array[][],
        parameters: Record<string, Float32Array>,
    ): boolean
}
declare function registerProcessor(
    name: string,
    processor: new (options?: AudioWorkletNodeOptions) => AudioWorkletProcessor,
): void

interface WorkletOptions {
    targetSampleRate?: number
    chunkSize?: number
}

interface WorkletControlMessage {
    type: 'pause' | 'resume' | 'stop' | 'cancel' | 'configure'
    targetSampleRate?: number
    chunkSize?: number
}

/**
 * Browser audio worklet. It emits normalized 16 kHz mono PCM in bounded
 * 640-sample messages and never writes audio to the network or a recording.
 */
class FilamentVoiceInputProcessor extends AudioWorkletProcessor {
    private resampler: AudioResampler
    private paused = false
    private stopped = false
    private chunkSize = 640

    constructor(options?: AudioWorkletNodeOptions) {
        super()
        const processorOptions = (options?.processorOptions ?? {}) as WorkletOptions
        this.chunkSize = processorOptions.chunkSize ?? 640
        this.resampler = new AudioResampler({
            inputSampleRate: sampleRate,
            outputSampleRate: processorOptions.targetSampleRate ?? 16_000,
            chunkSize: this.chunkSize,
        })
        this.port.onmessage = (event: MessageEvent<WorkletControlMessage>) => this.handleControl(event.data)
    }

    process(inputs: Float32Array[][]): boolean {
        if (this.stopped || this.paused) return !this.stopped

        const channels = inputs[0]
        const samples = channels?.[0]
        if (!samples || samples.length === 0) return true

        for (const block of this.resampler.push(samples)) this.emit(block)
        return true
    }

    private handleControl(message: WorkletControlMessage): void {
        if (message.type === 'pause') {
            this.paused = true
            return
        }
        if (message.type === 'resume') {
            this.paused = false
            return
        }
        if (message.type === 'cancel') {
            this.stopped = true
            this.resampler.reset()
            this.port.postMessage({ type: 'cancelled' })
            return
        }
        if (message.type === 'configure') {
            // Configuration is accepted for forward compatibility. The
            // processor is normally configured at construction time so no
            // samples are lost while a message is in flight.
            return
        }
        if (message.type === 'stop') {
            if (this.stopped) return
            this.stopped = true
            for (const block of this.resampler.flush()) this.emit(block, true)
            this.port.postMessage({ type: 'stopped' })
        }
    }

    private emit(samples: Float32Array, final = false): void {
        let sum = 0
        for (const sample of samples) sum += sample * sample
        const rms = samples.length === 0 ? 0 : Math.sqrt(sum / samples.length)
        this.port.postMessage({ type: 'audio', samples, rms, final }, [samples.buffer])
    }
}

registerProcessor('filament-voice-input', FilamentVoiceInputProcessor)
