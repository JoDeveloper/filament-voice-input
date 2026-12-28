import { options } from './voiceOptions'
import { it, expect, vi } from 'vitest'
import { RecognitionSession } from '../../resources/js/RecognitionSession'
import { matchesShortcut } from '../../resources/js/BrowserCompatibility'

function setup(maxDuration = 60) {
    const engine = {
        initialize: vi.fn(),
        loadModel: vi.fn(),
        start: vi.fn(),
        acceptAudio: vi.fn(),
        stop: vi.fn(async () => ({ text: 'سلام' })),
        cancel: vi.fn(),
        dispose: vi.fn(),
        workletUrl: 'blob:',
    }
    const capture = { start: vi.fn(), pause: vi.fn(), resume: vi.fn(), stop: vi.fn(), cancel: vi.fn() }
    const hooks = {
        state: vi.fn(),
        progress: vi.fn(),
        partial: vi.fn(),
        level: vi.fn(),
        time: vi.fn(),
        error: vi.fn(),
        final: vi.fn(),
    }
    const session = new RecognitionSession(engine, capture, options({ maxDuration }), hooks)
    return { engine, capture, hooks, session }
}

it('drains the microphone before final decoding, never double-finishes', async () => {
    const { session, engine, capture, hooks } = setup()
    await session.start()
    session.pause()
    expect(capture.pause).toHaveBeenCalledOnce()
    session.resume()
    await Promise.all([session.stop(), session.stop()])
    expect(capture.stop).toHaveBeenCalledBefore(engine.stop)
    expect(engine.stop).toHaveBeenCalledOnce()
    expect(hooks.final).toHaveBeenCalledWith('سلام')
})
it('never opens a microphone if cancelled while loading', async () => {
    const { session, engine, capture } = setup()
    const gate = Promise.withResolvers<void>()
    engine.loadModel.mockReturnValue(gate.promise)
    const started = session.start()
    await vi.waitFor(() => expect(engine.loadModel).toHaveBeenCalled())
    await session.cancel()
    gate.resolve()
    await started
    expect(capture.start).not.toHaveBeenCalled()
})

it('forwards live progress and partial callbacks while active', async () => {
    const { session, engine, hooks } = setup()
    await session.start()
    const initializeOptions = engine.initialize.mock.calls[0][0]
    initializeOptions.onProgress(4, 10)
    initializeOptions.onPartial('نص جزئي')

    expect(hooks.progress).toHaveBeenCalledWith(4, 10)
    expect(hooks.partial).toHaveBeenCalledWith('نص جزئي')
})
it('releases the microphone if worker decoding fails', async () => {
    const { session, engine, capture, hooks } = setup()
    engine.acceptAudio.mockRejectedValue(new Error('memory'))
    await session.start()
    const options = capture.start.mock.calls[0][0]
    await options.onAudio(new Float32Array(640)).catch(options.onError)
    await vi.waitFor(() => expect(hooks.error).toHaveBeenCalled())
    expect(capture.cancel).toHaveBeenCalled()
    expect(engine.cancel).toHaveBeenCalled()
})

it('enforces the 180-second limit by sample count and tears down once', async () => {
    const { session, engine, capture, hooks } = setup(180)
    await session.start()
    const onAudio = capture.start.mock.calls[0][0].onAudio as (samples: Float32Array) => Promise<void>
    const chunk = new Float32Array(640)

    for (let index = 0; index < 4501; index++) await onAudio(chunk)
    await vi.waitFor(() => expect(capture.stop).toHaveBeenCalledOnce())
    await vi.waitFor(() => expect(engine.stop).toHaveBeenCalledOnce())

    expect(engine.acceptAudio).toHaveBeenCalledTimes(4500)
    expect(session.reachedLimit).toBe(true)
    expect(hooks.final).toHaveBeenCalledWith('سلام')
})

it('makes repeated cancellation idempotent while startup is interrupted', async () => {
    const { session, engine, capture } = setup()
    const gate = Promise.withResolvers<void>()
    engine.initialize.mockReturnValue(gate.promise)
    const started = session.start()

    await vi.waitFor(() => expect(engine.initialize).toHaveBeenCalled())
    await Promise.all([session.cancel(), session.cancel(), session.cancel()])
    gate.resolve()
    await started

    expect(capture.start).not.toHaveBeenCalled()
    expect(engine.cancel).toHaveBeenCalledOnce()
})

it('stops on a local silence callback and runs the elapsed timer', async () => {
    vi.useFakeTimers()
    try {
        const { session, engine, capture, hooks } = setup()
        await session.start()
        const captureOptions = capture.start.mock.calls[0][0]
        vi.advanceTimersByTime(200)
        captureOptions.onSilence()
        await vi.waitFor(() => expect(capture.stop).toHaveBeenCalledOnce())

        expect(engine.stop).toHaveBeenCalledOnce()
        expect(hooks.time).toHaveBeenCalledWith(0)
    } finally {
        vi.useRealTimers()
    }
})

it('requires exact shortcut modifiers', () => {
    const e = { key: ' ', ctrlKey: true, shiftKey: false, metaKey: false, altKey: true } as KeyboardEvent
    expect(matchesShortcut('Ctrl+Alt+Space', e)).toBe(true)
    expect(matchesShortcut('Ctrl+Space', e)).toBe(false)
})

it('passes both acoustic readings to review when a second pass disagrees', async () => {
    const { session, engine, hooks } = setup()
    const result = { text: 'رقم 58791', originalText: 'رقم 5871' }
    engine.stop.mockResolvedValueOnce(result)
    await session.start()
    await session.stop()
    expect(hooks.final).toHaveBeenCalledWith(result.text, result.originalText)
})
