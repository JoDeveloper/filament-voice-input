import { it, expect, vi } from 'vitest'
import { RecognitionSession } from '../../resources/js/RecognitionSession'
import { matchesShortcut } from '../../resources/js/BrowserCompatibility'

function setup() {
    const engine = {
        initialize: vi.fn(),
        loadModel: vi.fn(),
        start: vi.fn(),
        acceptAudio: vi.fn(),
        stop: vi.fn(() => ({ text: 'سلام' })),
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
    const session = new RecognitionSession(engine, capture, { language: 'ar', maxDuration: 60 }, hooks)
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
    const gate = Promise.withResolvers()
    engine.loadModel.mockReturnValue(gate.promise)
    const started = session.start()
    await vi.waitFor(() => expect(engine.loadModel).toHaveBeenCalled())
    await session.cancel()
    gate.resolve()
    await started
    expect(capture.start).not.toHaveBeenCalled()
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
it('requires exact shortcut modifiers', () => {
    const e = { key: ' ', ctrlKey: true, shiftKey: false, metaKey: false, altKey: true }
    expect(matchesShortcut('Ctrl+Alt+Space', e)).toBe(true)
    expect(matchesShortcut('Ctrl+Space', e)).toBe(false)
})
