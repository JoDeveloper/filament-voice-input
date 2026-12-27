import { afterEach, describe, expect, it, vi } from 'vitest'
import { TinyAsrEngine } from '../../resources/js/engines/TinyAsrEngine'
import { TranscriptManager } from '../../resources/js/engines/TranscriptManager'

class FakeWorker {
    static instances: FakeWorker[] = []
    onmessage: ((event: MessageEvent) => void) | null = null
    onerror: ((event: ErrorEvent) => void) | null = null
    onmessageerror: ((event: MessageEvent) => void) | null = null
    terminated = false
    constructor() {
        FakeWorker.instances.push(this)
    }
    postMessage(message: { type: string; requestId: number }): void {
        const reply = (data: Record<string, unknown>) =>
            queueMicrotask(() => this.onmessage?.({ data } as MessageEvent))
        if (message.type === 'init') reply({ type: 'ready', requestId: message.requestId })
        if (message.type === 'start') reply({ type: 'started', requestId: message.requestId })
        if (message.type === 'audio')
            reply({
                type: 'events',
                requestId: message.requestId,
                events: [{ type: 'partial', open: [{ text: 'مرحبا' }], tail: [] }],
            })
        if (message.type === 'stop')
            reply({
                type: 'stopped',
                requestId: message.requestId,
                events: [{ type: 'commit', words: [{ text: 'مرحبا' }] }],
            })
        if (message.type === 'cancel') reply({ type: 'cancelled', requestId: message.requestId })
    }
    terminate(): void {
        this.terminated = true
    }
}

const manager = {
    resolve: () => ({ id: 'ar', language: 'ar', model: {} }),
    load: async (_language: string, options: { onProgress: (loaded: number, total: number) => void }) => {
        options.onProgress(1, 1)
        return {
            wasm: new ArrayBuffer(1),
            worker: new ArrayBuffer(1),
            worklet: new ArrayBuffer(1),
            model: new ArrayBuffer(1),
            vad: new ArrayBuffer(1),
        }
    },
}

afterEach(() => {
    vi.unstubAllGlobals()
    FakeWorker.instances.length = 0
})

describe('TranscriptManager', () => {
    it('replaces provisional output and keeps committed words', () => {
        const transcript = new TranscriptManager()
        transcript.apply({ type: 'partial', open: [{ text: 'ألف' }], tail: [] })
        expect(transcript.text).toBe('ألف')
        transcript.apply({ type: 'partial', open: [{ text: 'باء' }], tail: [] })
        expect(transcript.text).toBe('باء')
        transcript.apply({ type: 'commit', words: [{ text: 'باء' }] })
        expect(transcript.finalText).toBe('باء')
    })

    it('preserves TinyASR join and newline markers', () => {
        expect(
            TranscriptManager.wordsToText([
                { text: 'أ' },
                { text: 'ب', join: true },
                { text: '\n', join: true },
                { text: 'ج' },
            ]),
        ).toBe('أب\nج')
    })
})

describe('TinyAsrEngine', () => {
    it('loads in a worker and returns final text without appending partials', async () => {
        vi.stubGlobal('Worker', FakeWorker)
        vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:voice'), revokeObjectURL: vi.fn() })
        vi.stubGlobal(
            'Blob',
            class {
                constructor(public parts: unknown[]) {}
            },
        )
        const onPartial = vi.fn()
        const engine = new TinyAsrEngine(manager)
        await engine.initialize({
            signal: new AbortController().signal,
            cache: true,
            onProgress: vi.fn(),
            onPartial,
        })
        await engine.loadModel('ar-SA')
        await engine.start()
        await engine.acceptAudio(new Float32Array([0.1, 0.2]))
        expect(engine.transcriptText).toBe('مرحبا')
        expect((await engine.stop()).text).toBe('مرحبا')
        expect(onPartial).toHaveBeenCalled()
        await engine.dispose()
        expect(FakeWorker.instances[0].terminated).toBe(true)
    })

    it('does not transfer the caller-owned audio buffer', async () => {
        vi.stubGlobal('Worker', FakeWorker)
        vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:voice'), revokeObjectURL: vi.fn() })
        vi.stubGlobal(
            'Blob',
            class {
                constructor(public parts: unknown[]) {}
            },
        )
        const engine = new TinyAsrEngine(manager)
        await engine.initialize({
            signal: new AbortController().signal,
            cache: true,
            onProgress: vi.fn(),
            onPartial: vi.fn(),
        })
        await engine.loadModel('ar')
        await engine.start()
        const samples = new Float32Array([1, 2])
        await engine.acceptAudio(samples)
        expect([...samples]).toEqual([1, 2])
        await engine.cancel()
        await engine.dispose()
    })
})
