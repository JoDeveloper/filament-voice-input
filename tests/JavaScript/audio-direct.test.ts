import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { AudioCapture } from '../../resources/js/audio/AudioCapture'
import { AudioResampler } from '../../resources/js/audio/AudioResampler'
import { VoiceActivityDetector } from '../../resources/js/audio/VoiceActivityDetector'

interface ProcessorPort {
    onmessage: ((event: MessageEvent<{ type: string }>) => void) | null
    messages: Array<{ data: unknown; transfer: Transferable[] }>
    postMessage(data: unknown, transfer?: Transferable[]): void
}

interface ProcessorInstance {
    port: ProcessorPort
    process(
        inputs: Float32Array[][],
        outputs?: Float32Array[][],
        parameters?: Record<string, Float32Array>,
    ): boolean
}

let RegisteredProcessor: (new (options?: AudioWorkletNodeOptions) => ProcessorInstance) | undefined

function makeProcessorPort(): ProcessorPort {
    return {
        onmessage: null,
        messages: [],
        postMessage(data, transfer = []) {
            this.messages.push({ data, transfer })
        },
    }
}

beforeAll(async () => {
    class StubAudioWorkletProcessor {
        readonly port: ProcessorPort

        constructor() {
            this.port = makeProcessorPort()
        }
    }

    Object.defineProperty(globalThis, 'AudioWorkletProcessor', {
        configurable: true,
        value: StubAudioWorkletProcessor,
    })
    Object.defineProperty(globalThis, 'sampleRate', {
        configurable: true,
        value: 48_000,
    })
    Object.defineProperty(globalThis, 'registerProcessor', {
        configurable: true,
        value: (_name: string, processor: new (options?: AudioWorkletNodeOptions) => ProcessorInstance) => {
            RegisteredProcessor = processor
        },
    })
    await import('../../resources/js/audio/worklet')
})

afterEach(() => {
    vi.restoreAllMocks()
})

describe('AudioWorklet processor through its real registration boundary', () => {
    it('registers, emits resampled transferable audio with RMS, and flushes on stop', () => {
        expect(RegisteredProcessor).toBeDefined()
        const processor = new RegisteredProcessor!({
            processorOptions: { targetSampleRate: 16_000, chunkSize: 4 },
        })

        const input = new Float32Array(200).fill(0.25)
        expect(processor.process([[input]])).toBe(true)
        const audio = processor.port.messages.filter((message) => {
            return (message.data as { type?: string }).type === 'audio'
        })
        expect(audio.length).toBeGreaterThan(0)
        expect(audio.every((message) => message.transfer.length === 1)).toBe(true)
        expect(
            audio.every((message) => {
                const data = message.data as {
                    samples: Float32Array
                    rms: number
                    final: boolean
                }
                return (
                    data.samples instanceof Float32Array && Number.isFinite(data.rms) && data.final === false
                )
            }),
        ).toBe(true)

        processor.port.onmessage?.({ data: { type: 'stop' } } as MessageEvent<{
            type: string
        }>)
        const finalAudio = processor.port.messages.filter((message) => {
            const data = message.data as { type?: string; final?: boolean }
            return data.type === 'audio' && data.final === true
        })
        expect(finalAudio.length).toBeGreaterThan(0)
        expect(processor.port.messages.at(-1)?.data).toEqual({ type: 'stopped' })
        expect(processor.process([[input]])).toBe(false)
    })

    it('pauses without consuming audio, resumes, accepts configure, and handles empty input', () => {
        const processor = new RegisteredProcessor!({
            processorOptions: { targetSampleRate: 16_000, chunkSize: 4 },
        })
        const input = new Float32Array(200).fill(0.2)
        expect(processor.process([[]])).toBe(true)
        processor.port.onmessage?.({ data: { type: 'pause' } } as MessageEvent<{
            type: string
        }>)
        const pausedCount = processor.port.messages.length
        expect(processor.process([[input]])).toBe(true)
        expect(processor.port.messages).toHaveLength(pausedCount)

        processor.port.onmessage?.(
            new MessageEvent('message', {
                data: { type: 'configure', targetSampleRate: 16_000 },
            }),
        )
        processor.port.onmessage?.({ data: { type: 'resume' } } as MessageEvent<{
            type: string
        }>)
        expect(processor.process([[input]])).toBe(true)
        expect(processor.port.messages.length).toBeGreaterThan(pausedCount)
    })

    it('cancels and resets without emitting audio after cancellation', () => {
        const processor = new RegisteredProcessor!({
            processorOptions: { targetSampleRate: 16_000, chunkSize: 4 },
        })
        processor.port.onmessage?.({ data: { type: 'cancel' } } as MessageEvent<{
            type: string
        }>)
        expect(processor.port.messages.at(-1)?.data).toEqual({ type: 'cancelled' })
        expect(processor.process([[new Float32Array(200)]])).toBe(false)
        expect(processor.port.messages).toHaveLength(1)
    })
})

function installCaptureHarness() {
    const onmessage: { current: ((event: MessageEvent) => void) | null } = {
        current: null,
    }
    const port = {
        postMessage: vi.fn((message: { type: string }) => {
            if (message.type === 'stop') onmessage.current?.({ data: { type: 'stopped' } } as MessageEvent)
        }),
        get onmessage() {
            return onmessage.current
        },
        set onmessage(handler: ((event: MessageEvent) => void) | null) {
            onmessage.current = handler
        },
    }
    const track = { stop: vi.fn(), onended: null, addEventListener: vi.fn() }
    const stream = { getTracks: () => [track], getAudioTracks: () => [track] }
    const context = {
        audioWorklet: { addModule: vi.fn().mockResolvedValue(undefined) },
        createGain: () => ({
            gain: { value: 1 },
            connect: vi.fn(),
            disconnect: vi.fn(),
        }),
        createMediaStreamSource: () => ({ connect: vi.fn(), disconnect: vi.fn() }),
        destination: {},
        state: 'running',
        resume: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
        onstatechange: null as (() => void) | null,
    }
    class MockAudioContext {
        constructor() {
            return context
        }
    }
    class MockAudioWorkletNode {
        port = port
        onprocessorerror: ((event: Event) => void) | null = null
        connect = vi.fn()
        disconnect = vi.fn()
    }
    Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: {
            mediaDevices: { getUserMedia: vi.fn().mockResolvedValue(stream) },
        },
    })
    Object.defineProperty(globalThis, 'AudioContext', {
        configurable: true,
        value: MockAudioContext,
    })
    Object.defineProperty(globalThis, 'AudioWorkletNode', {
        configurable: true,
        value: MockAudioWorkletNode,
    })
    Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: { isSecureContext: true },
    })
    return {
        context,
        port,
        track,
        stream,
        emit: (data: unknown) => onmessage.current?.({ data } as MessageEvent),
    }
}

describe('AudioCapture public controls', () => {
    it('exposes status and queuedChunks, pauses and resumes, and cleans up', async () => {
        const harness = installCaptureHarness()
        let release: (() => void) | undefined
        const pending = new Promise<void>((resolve) => {
            release = resolve
        })
        const queued: Float32Array[] = []
        const capture = new AudioCapture()
        await capture.start({
            workletUrl: '/voice-worklet.js',
            signal: new AbortController().signal,
            onAudio: async (samples) => {
                queued.push(samples)
                await pending
            },
            onLevel: vi.fn(),
            onError: vi.fn(),
            noiseSuppression: true,
            echoCancellation: true,
            autoGainControl: true,
            silenceTimeout: 0,
            onSilence: vi.fn(),
        })
        expect(capture.status).toBe('recording')
        capture.pause()
        expect(capture.status).toBe('paused')
        expect(harness.port.postMessage).toHaveBeenCalledWith({ type: 'pause' })
        capture.resume()
        expect(capture.status).toBe('recording')
        expect(harness.port.postMessage).toHaveBeenCalledWith({ type: 'resume' })

        harness.emit({ type: 'audio', samples: new Float32Array([0.1]) })
        harness.emit({ type: 'audio', samples: new Float32Array([0.2]) })
        await Promise.resolve()
        expect(capture.queuedChunks).toBe(1)
        release?.()
        await capture.stop()
        expect(queued).toHaveLength(2)
        expect(capture.status).toBe('idle')
        expect(harness.track.stop).toHaveBeenCalledOnce()
        expect(harness.context.close).toHaveBeenCalledOnce()
    })

    it('accepts cancel while idle and can be cancelled repeatedly after a take', async () => {
        const capture = new AudioCapture()
        await capture.cancel()
        expect(capture.status).toBe('idle')

        const harness = installCaptureHarness()
        await capture.start({
            workletUrl: '/voice-worklet.js',
            signal: new AbortController().signal,
            onAudio: async () => undefined,
            onLevel: vi.fn(),
            onError: vi.fn(),
            noiseSuppression: true,
            echoCancellation: true,
            autoGainControl: true,
            silenceTimeout: 0,
            onSilence: vi.fn(),
        })
        await Promise.all([capture.cancel(), capture.cancel(), capture.cancel()])
        expect(capture.status).toBe('idle')
        expect(harness.track.stop).toHaveBeenCalledOnce()
    })
})

describe('AudioResampler public API', () => {
    it('exposes rates, validates options, and reset clears pending output', () => {
        const resampler = new AudioResampler({
            inputSampleRate: 48_000,
            outputSampleRate: 16_000,
            chunkSize: 8,
        })
        expect(resampler.inputRate).toBe(48_000)
        expect(resampler.outputRate).toBe(16_000)
        expect(resampler.push(new Float32Array(7))).toEqual([])
        resampler.reset()
        expect(resampler.flush()).toEqual([])
        expect(() => new AudioResampler(0)).toThrow(RangeError)
        expect(() => new AudioResampler({ inputSampleRate: 16_000, outputSampleRate: 0 })).toThrow(RangeError)
        expect(() => new AudioResampler({ inputSampleRate: 16_000, chunkSize: 0 })).toThrow(RangeError)
    })
})

describe('VoiceActivityDetector public API', () => {
    it('reports timeout, exposes isTimedOut, and reset clears it', () => {
        const detector = new VoiceActivityDetector({ silenceTimeout: 0.1 })
        expect(detector.isTimedOut).toBe(false)
        detector.update(0, 0.1)
        expect(detector.isTimedOut).toBe(true)
        detector.reset()
        expect(detector.isTimedOut).toBe(false)
        expect(detector.process(new Float32Array([0.2, -0.2])).speaking).toBe(true)
        expect(detector.update(Number.NaN, 0.01).rms).toBe(0)
    })
})
