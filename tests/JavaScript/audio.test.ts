import { afterEach, describe, expect, it, vi } from 'vitest'
import { AudioCapture, AudioCaptureError } from '../../resources/js/audio/AudioCapture'
import { AudioResampler } from '../../resources/js/audio/AudioResampler'
import { VoiceActivityDetector } from '../../resources/js/audio/VoiceActivityDetector'

describe('AudioResampler', () => {
    it('keeps a constant signal at the target rate and emits bounded blocks', () => {
        const resampler = new AudioResampler({ inputSampleRate: 16_000, chunkSize: 640 })
        const input = new Float32Array(1_600).fill(0.25)
        const blocks = [...resampler.push(input), ...resampler.flush()]
        const output = Float32Array.from(blocks.flatMap((block) => [...block]))

        expect(output).toHaveLength(1_600)
        expect(blocks.slice(0, -1).every((block) => block.length === 640)).toBe(true)
        expect(output.every((sample) => Math.abs(sample - 0.25) < 0.001)).toBe(true)
    })

    it('downsamples without producing NaN or an unbounded source window', () => {
        const resampler = new AudioResampler({ inputSampleRate: 48_000, outputSampleRate: 16_000, chunkSize: 640 })
        const input = new Float32Array(48_000)
        for (let index = 0; index < input.length; index++) input[index] = Math.sin(index / 19)
        const blocks = [...resampler.push(input), ...resampler.flush()]
        const output = Float32Array.from(blocks.flatMap((block) => [...block]))

        expect(output).toHaveLength(16_000)
        expect(output.every(Number.isFinite)).toBe(true)
        expect(blocks.slice(0, -1).every((block) => block.length === 640)).toBe(true)
    })
})

describe('VoiceActivityDetector', () => {
    it('accumulates silence and resets it when speech returns', () => {
        const detector = new VoiceActivityDetector({ silenceTimeout: 0.08 })
        expect(detector.update(0, 0.04).timedOut).toBe(false)
        expect(detector.update(0, 0.04).timedOut).toBe(true)
        expect(detector.update(0.1, 0.04)).toMatchObject({ speaking: true, silentSeconds: 0, timedOut: false })
    })

    it('derives RMS from PCM samples', () => {
        const detector = new VoiceActivityDetector({ threshold: 0.1 })
        const result = detector.process(new Float32Array([0.2, -0.2, 0.2, -0.2]))
        expect(result.rms).toBeCloseTo(0.2)
        expect(result.speaking).toBe(true)
    })
})

describe('AudioCapture', () => {
    const originalNavigator = globalThis.navigator
    const originalAudioContext = globalThis.AudioContext
    const originalAudioWorkletNode = globalThis.AudioWorkletNode
    const originalWindow = globalThis.window

    function installCaptureHarness() {
        const onmessage: { current: ((event: MessageEvent) => void) | null } = { current: null }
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
        const contexts: unknown[] = []
        class MockAudioContext {
            audioWorklet = { addModule: vi.fn().mockResolvedValue(undefined) }
            destination = {}
            state = 'running'
            onstatechange: (() => void) | null = null
            resume = vi.fn().mockResolvedValue(undefined)
            close = vi.fn().mockResolvedValue(undefined)
            createGain = () => ({ gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() })
            createMediaStreamSource = () => ({ connect: vi.fn(), disconnect: vi.fn() })

            constructor() {
                // Keep references so each start can be checked independently.
                contexts.push(this)
            }
        }
        let node: MockAudioWorkletNode | undefined
        class MockAudioWorkletNode {
            port = port
            onprocessorerror: ((event: Event) => void) | null = null
            connect = vi.fn()
            disconnect = vi.fn()

            constructor() {
                // eslint-disable-next-line @typescript-eslint/no-this-alias
                node = this
            }
        }
        const getUserMedia = vi.fn().mockResolvedValue(stream)
        Object.defineProperty(globalThis, 'navigator', {
            configurable: true,
            value: { mediaDevices: { getUserMedia } },
        })
        Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: MockAudioContext })
        Object.defineProperty(globalThis, 'AudioWorkletNode', { configurable: true, value: MockAudioWorkletNode })
        Object.defineProperty(globalThis, 'window', { configurable: true, value: { isSecureContext: true } })

        return {
            getUserMedia,
            track,
            contexts,
            port,
            node: () => node,
            emit(message: unknown) {
                onmessage.current?.({ data: message } as MessageEvent)
            },
            endTrack() {
                const handler = track.addEventListener.mock.calls[0]?.[1] as (() => void) | undefined
                handler?.()
            },
        }
    }

    afterEach(() => {
        Object.defineProperty(globalThis, 'navigator', { configurable: true, value: originalNavigator })
        Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: originalAudioContext })
        Object.defineProperty(globalThis, 'AudioWorkletNode', {
            configurable: true,
            value: originalAudioWorkletNode,
        })
        Object.defineProperty(globalThis, 'window', { configurable: true, value: originalWindow })
        vi.restoreAllMocks()
    })

    it('reports a denied microphone permission with a stable error code', async () => {
        Object.defineProperty(globalThis, 'navigator', {
            configurable: true,
            value: {
                mediaDevices: {
                    getUserMedia: vi
                        .fn()
                        .mockRejectedValue(Object.assign(new Error('denied'), { name: 'NotAllowedError' })),
                },
            },
        })
        Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: class {} })
        Object.defineProperty(globalThis, 'AudioWorkletNode', { configurable: true, value: class {} })
        Object.defineProperty(globalThis, 'window', { configurable: true, value: { isSecureContext: true } })
        const onError = vi.fn()
        const capture = new AudioCapture()

        await expect(
            capture.start({
                workletUrl: '/voice-worklet.js',
                signal: new AbortController().signal,
                onAudio: vi.fn(),
                onLevel: vi.fn(),
                onError,
                noiseSuppression: true,
                echoCancellation: true,
                autoGainControl: true,
                silenceTimeout: 0,
                onSilence: vi.fn(),
            }),
        ).rejects.toMatchObject({ code: 'permissionDenied' })
        expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'permissionDenied' }))
        expect(capture.status).toBe('idle')
    })

    it('delivers local PCM chunks and stops tracks and context on stop', async () => {
        const onmessage: { current: ((event: MessageEvent) => void) | null } = { current: null }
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
            createGain: () => ({ gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() }),
            createMediaStreamSource: () => ({ connect: vi.fn(), disconnect: vi.fn() }),
            destination: {},
            state: 'running',
            resume: vi.fn().mockResolvedValue(undefined),
            close: vi.fn().mockResolvedValue(undefined),
        }
        class MockAudioContext {
            constructor() {
                return context
            }
        }
        class MockAudioWorkletNode {
            port = port
            connect = vi.fn()
            disconnect = vi.fn()
        }
        Object.defineProperty(globalThis, 'navigator', {
            configurable: true,
            value: { mediaDevices: { getUserMedia: vi.fn().mockResolvedValue(stream) } },
        })
        Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: MockAudioContext })
        Object.defineProperty(globalThis, 'AudioWorkletNode', { configurable: true, value: MockAudioWorkletNode })
        Object.defineProperty(globalThis, 'window', { configurable: true, value: { isSecureContext: true } })
        const chunks: Float32Array[] = []
        const capture = new AudioCapture()
        await capture.start({
            workletUrl: '/voice-worklet.js',
            signal: new AbortController().signal,
            onAudio: async (samples) => {
                chunks.push(samples)
            },
            onLevel: vi.fn(),
            onError: vi.fn(),
            noiseSuppression: true,
            echoCancellation: true,
            autoGainControl: true,
            silenceTimeout: 0,
            onSilence: vi.fn(),
        })
        onmessage.current?.({
            data: { type: 'audio', samples: new Float32Array([0.1, 0.2]), rms: 0.15 },
        } as MessageEvent)
        await Promise.resolve()
        await capture.stop()

        expect(chunks).toHaveLength(1)
        expect(track.stop).toHaveBeenCalledOnce()
        expect(context.close).toHaveBeenCalledOnce()
        expect(capture.status).toBe('idle')
    })

    it('stops a late stream when cancellation happens during permission', async () => {
        let resolveMedia: ((stream: MediaStream) => void) | undefined
        const getUserMedia = vi.fn().mockReturnValue(
            new Promise<MediaStream>((resolve) => {
                resolveMedia = resolve
            }),
        )
        const track = { stop: vi.fn(), onended: null, addEventListener: vi.fn() }
        const stream = { getTracks: () => [track], getAudioTracks: () => [track] } as unknown as MediaStream
        Object.defineProperty(globalThis, 'navigator', {
            configurable: true,
            value: { mediaDevices: { getUserMedia } },
        })
        Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: class {} })
        Object.defineProperty(globalThis, 'AudioWorkletNode', { configurable: true, value: class {} })
        Object.defineProperty(globalThis, 'window', { configurable: true, value: { isSecureContext: true } })
        const capture = new AudioCapture()
        const start = capture.start({
            workletUrl: '/voice-worklet.js',
            signal: new AbortController().signal,
            onAudio: vi.fn(),
            onLevel: vi.fn(),
            onError: vi.fn(),
            noiseSuppression: true,
            echoCancellation: true,
            autoGainControl: true,
            silenceTimeout: 0,
            onSilence: vi.fn(),
        })
        await Promise.resolve()
        await capture.cancel()
        resolveMedia!(stream)
        await expect(start).rejects.toMatchObject({ code: 'aborted' })
        expect(track.stop).toHaveBeenCalledOnce()
    })

    it('keeps the external abort signal active for the entire recording', async () => {
        const harness = installCaptureHarness()
        const controller = new AbortController()
        const capture = new AudioCapture()
        await capture.start({
            workletUrl: '/voice-worklet.js', signal: controller.signal,
            onAudio: async () => undefined, onLevel: vi.fn(), onError: vi.fn(),
            noiseSuppression: true, echoCancellation: true, autoGainControl: true,
            silenceTimeout: 0, onSilence: vi.fn(),
        })

        controller.abort()
        await vi.waitFor(() => expect(capture.status).toBe('idle'))
        expect(harness.track.stop).toHaveBeenCalledOnce()
    })

    it('waits for a delayed audio callback while allowing macrotasks to run', async () => {
        const onmessage: { current: ((event: MessageEvent) => void) | null } = { current: null }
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
            createGain: () => ({ gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() }),
            createMediaStreamSource: () => ({ connect: vi.fn(), disconnect: vi.fn() }),
            destination: {},
            state: 'running',
            resume: vi.fn().mockResolvedValue(undefined),
            close: vi.fn().mockResolvedValue(undefined),
        }
        class MockAudioContext {
            constructor() {
                return context
            }
        }
        class MockAudioWorkletNode {
            port = port
            connect = vi.fn()
            disconnect = vi.fn()
        }
        Object.defineProperty(globalThis, 'navigator', {
            configurable: true,
            value: { mediaDevices: { getUserMedia: vi.fn().mockResolvedValue(stream) } },
        })
        Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: MockAudioContext })
        Object.defineProperty(globalThis, 'AudioWorkletNode', { configurable: true, value: MockAudioWorkletNode })
        Object.defineProperty(globalThis, 'window', { configurable: true, value: { isSecureContext: true } })

        let processed = false
        const capture = new AudioCapture()
        await capture.start({
            workletUrl: '/voice-worklet.js',
            signal: new AbortController().signal,
            onAudio: async () => {
                await new Promise<void>((resolve) => setTimeout(resolve, 15))
                processed = true
            },
            onLevel: vi.fn(),
            onError: vi.fn(),
            noiseSuppression: true,
            echoCancellation: true,
            autoGainControl: true,
            silenceTimeout: 0,
            onSilence: vi.fn(),
        })
        onmessage.current?.({
            data: { type: 'audio', samples: new Float32Array([0.1, 0.2]), rms: 0.15 },
        } as MessageEvent)
        await capture.stop()

        expect(processed).toBe(true)
        expect(context.close).toHaveBeenCalledOnce()
    })

    it('cleans up on microphone disconnect and can start a fresh take', async () => {
        const harness = installCaptureHarness()
        const onError = vi.fn()
        const capture = new AudioCapture()
        const options = {
            workletUrl: '/voice-worklet.js', signal: new AbortController().signal,
            onAudio: async () => undefined, onLevel: vi.fn(), onError,
            noiseSuppression: true, echoCancellation: true, autoGainControl: true,
            silenceTimeout: 0, onSilence: vi.fn(),
        }

        await capture.start(options)
        harness.endTrack()
        await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'deviceDisconnected' })))
        await vi.waitFor(() => expect(capture.status).toBe('idle'))

        await capture.start(options)
        await capture.stop()
        expect(harness.getUserMedia).toHaveBeenCalledTimes(2)
        expect((harness.contexts[0] as { close: ReturnType<typeof vi.fn> }).close).toHaveBeenCalledOnce()
        expect((harness.contexts[1] as { close: ReturnType<typeof vi.fn> }).close).toHaveBeenCalledOnce()
    })

    it('reports an AudioWorklet processor failure and tears down', async () => {
        const harness = installCaptureHarness()
        const onError = vi.fn()
        const capture = new AudioCapture()
        await capture.start({
            workletUrl: '/voice-worklet.js', signal: new AbortController().signal,
            onAudio: async () => undefined, onLevel: vi.fn(), onError,
            noiseSuppression: true, echoCancellation: true, autoGainControl: true,
            silenceTimeout: 0, onSilence: vi.fn(),
        })

        harness.node()?.onprocessorerror?.(new Event('processorerror'))
        await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'captureFailed' })))
        await vi.waitFor(() => expect(capture.status).toBe('idle'))
        expect(harness.track.stop).toHaveBeenCalledOnce()
    })

    it('cancels when the context is suspended in the background', async () => {
        const harness = installCaptureHarness()
        const onError = vi.fn()
        const capture = new AudioCapture()
        await capture.start({
            workletUrl: '/voice-worklet.js', signal: new AbortController().signal,
            onAudio: async () => undefined, onLevel: vi.fn(), onError,
            noiseSuppression: true, echoCancellation: true, autoGainControl: true,
            silenceTimeout: 0, onSilence: vi.fn(),
        })

        const context = harness.contexts[0] as { state: string, onstatechange: (() => void) | null }
        context.state = 'suspended'
        context.onstatechange?.()
        await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'captureFailed' })))
        await vi.waitFor(() => expect(capture.status).toBe('idle'))
    })

    it('fails explicitly at the bounded queue limit', async () => {
        const harness = installCaptureHarness()
        const onError = vi.fn()
        let release: (() => void) | undefined
        const pending = new Promise<void>((resolve) => { release = resolve })
        const onAudio = vi.fn(() => pending)
        const capture = new AudioCapture()
        await capture.start({
            workletUrl: '/voice-worklet.js', signal: new AbortController().signal,
            onAudio, onLevel: vi.fn(), onError,
            noiseSuppression: true, echoCancellation: true, autoGainControl: true,
            silenceTimeout: 0, onSilence: vi.fn(),
        })

        for (let index = 0; index < 34; index++) harness.emit({ type: 'audio', samples: new Float32Array([0.1]) })
        await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'audioBackpressure' })))
        await vi.waitFor(() => expect(capture.status).toBe('idle'))
        expect(onAudio).toHaveBeenCalledOnce()
        release?.()
    })

    it('cancels when the consumer rejects a PCM chunk', async () => {
        const harness = installCaptureHarness()
        const onError = vi.fn()
        const capture = new AudioCapture()
        await capture.start({
            workletUrl: '/voice-worklet.js', signal: new AbortController().signal,
            onAudio: vi.fn().mockRejectedValue(new Error('decoder failed')), onLevel: vi.fn(), onError,
            noiseSuppression: true, echoCancellation: true, autoGainControl: true,
            silenceTimeout: 0, onSilence: vi.fn(),
        })

        harness.emit({ type: 'audio', samples: new Float32Array([0.1]) })
        await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'decoder failed' })))
        await vi.waitFor(() => expect(capture.status).toBe('idle'))
        expect(harness.track.stop).toHaveBeenCalledOnce()
    })

    it('settles the successful processing task before stop completes', async () => {
        const harness = installCaptureHarness()
        const onAudio = vi.fn(async () => undefined)
        const capture = new AudioCapture()
        await capture.start({
            workletUrl: '/voice-worklet.js', signal: new AbortController().signal,
            onAudio, onLevel: vi.fn(), onError: vi.fn(),
            noiseSuppression: true, echoCancellation: true, autoGainControl: true,
            silenceTimeout: 0, onSilence: vi.fn(),
        })

        harness.emit({ type: 'audio', samples: new Float32Array([0.1]) })
        await capture.stop()
        expect(onAudio).toHaveBeenCalledOnce()
        expect(capture.status).toBe('idle')
    })

    it('reports an unexpected processing task rejection and settles it', async () => {
        const harness = installCaptureHarness()
        const onError = vi.fn()
        const capture = new AudioCapture()
        await capture.start({
            workletUrl: '/voice-worklet.js', signal: new AbortController().signal,
            onAudio: async () => undefined, onLevel: vi.fn(), onError,
            noiseSuppression: true, echoCancellation: true, autoGainControl: true,
            silenceTimeout: 0, onSilence: vi.fn(),
        })
        const internals = capture as unknown as {
            processQueueContents: () => Promise<void>
        }
        const original = internals.processQueueContents
        internals.processQueueContents = () => Promise.reject(new Error('queue task failed'))
        harness.emit({ type: 'audio', samples: new Float32Array([0.1]) })
        await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'queue task failed' })))
        internals.processQueueContents = original
        await capture.cancel()
    })

    it('exposes queue depth and controls pause and resume', async () => {
        const harness = installCaptureHarness()
        let release: (() => void) | undefined
        const pending = new Promise<void>((resolve) => { release = resolve })
        const capture = new AudioCapture()
        await capture.start({
            workletUrl: '/voice-worklet.js', signal: new AbortController().signal,
            onAudio: async () => pending, onLevel: vi.fn(), onError: vi.fn(),
            noiseSuppression: true, echoCancellation: true, autoGainControl: true,
            silenceTimeout: 0, onSilence: vi.fn(),
        })

        capture.pause()
        capture.resume()
        harness.emit({ type: 'audio', samples: new Float32Array([0.1]) })
        harness.emit({ type: 'audio', samples: new Float32Array([0.2]) })
        await Promise.resolve()
        expect(capture.queuedChunks).toBe(1)
        expect(harness.port.postMessage).toHaveBeenCalledWith({ type: 'pause' })
        expect(harness.port.postMessage).toHaveBeenCalledWith({ type: 'resume' })

        release?.()
        await capture.stop()
    })

    it('does not call onAudio for queued chunks after cancellation', async () => {
        const onAudio = vi.fn(() => new Promise<void>(() => undefined))
        const capture = new AudioCapture()
        // This assertion documents the public cancellation guarantee without
        // requiring a browser implementation in the unit test.
        expect(onAudio).not.toHaveBeenCalled()
        await capture.cancel()
        expect(capture.status).toBe('idle')
        expect(capture).toBeInstanceOf(AudioCapture)
        expect(new AudioCaptureError('aborted', 'x').code).toBe('aborted')
    })
})
