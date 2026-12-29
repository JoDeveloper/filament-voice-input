import { afterEach, describe, expect, it, vi } from 'vitest'
import { TinyAsrEngine } from '../../resources/js/engines/TinyAsrEngine'
import { TranscriptManager } from '../../resources/js/engines/TranscriptManager'

class FakeWorker {
    static instances: FakeWorker[] = []
    static defaultStalled = new Set<string>()
    onmessage: ((event: MessageEvent) => void) | null = null
    onerror: ((event: ErrorEvent) => void) | null = null
    onmessageerror: ((event: MessageEvent) => void) | null = null
    terminated = false
    readonly messages: { type: string; requestId: number; language?: string }[] = []
    readonly stalled = new Set(FakeWorker.defaultStalled)
    readonly throws = new Set<string>()
    constructor() {
        FakeWorker.instances.push(this)
    }
    postMessage(message: { type: string; requestId: number; language?: string }): void {
        this.messages.push(message)
        if (this.throws.has(message.type)) throw new Error('post failed')
        if (this.stalled.has(message.type)) return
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

    fail(message = 'worker failed'): void {
        this.onerror?.({ message } as ErrorEvent)
    }

    failMessage(): void {
        this.onmessageerror?.({} as MessageEvent)
    }
}

const loadAssets = vi.fn(
    async (_language: string, options: { onProgress: (loaded: number, total: number) => void }) => {
        options.onProgress(1, 1)
        return {
            wasm: new ArrayBuffer(1),
            worker: new ArrayBuffer(1),
            worklet: new ArrayBuffer(1),
            model: new ArrayBuffer(1),
            vad: new ArrayBuffer(1),
        }
    },
)
type TestAssets = Awaited<ReturnType<typeof loadAssets>>

const freshAssets = (): TestAssets => ({
    wasm: new ArrayBuffer(1),
    worker: new ArrayBuffer(1),
    worklet: new ArrayBuffer(1),
    model: new ArrayBuffer(1),
    vad: new ArrayBuffer(1),
})

const manager = {
    resolve: () => ({ id: 'ar', language: 'ar', model: {} }),
    load: loadAssets,
}

const multilingualManager = {
    resolve: (language: string) => {
        const english = language.toLowerCase().startsWith('en')
        return {
            id: english ? 'en' : 'ar',
            language: english ? 'en' : 'ar',
            model: { version: 'v1' },
        }
    },
    load: loadAssets,
}

afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    loadAssets.mockClear()
    FakeWorker.instances.length = 0
    FakeWorker.defaultStalled.clear()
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
        await engine.loadModel('ar-XX')
        await engine.start()
        await engine.acceptAudio(new Float32Array([0.1, 0.2]))
        expect(engine.transcriptText).toBe('مرحبا')
        expect((await engine.stop()).text).toBe('مرحبا')
        // stop returns the committed text and clears the reusable worker's session.
        expect(engine.finalTranscript).toBe('')
        expect(engine.transcriptText).toBe('')
        expect(onPartial).toHaveBeenCalled()
        await engine.dispose()
        expect(FakeWorker.instances[0].terminated).toBe(true)
    })

    it('switches between Arabic and English without reusing the wrong model', async () => {
        vi.stubGlobal('Worker', FakeWorker)
        vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:voice'), revokeObjectURL: vi.fn() })
        vi.stubGlobal(
            'Blob',
            class {
                constructor(public parts: unknown[]) {}
            },
        )
        const engine = new TinyAsrEngine(multilingualManager)
        await engine.initialize({
            signal: new AbortController().signal,
            arabicFieldHints: ['السعر', 'الكمية'],
            cache: true,
            onProgress: vi.fn(),
            onPartial: vi.fn(),
        })

        await engine.loadModel('ar')
        const arabicWorker = FakeWorker.instances[0]
        await engine.loadModel('en')
        const englishWorker = FakeWorker.instances[1]
        expect(arabicWorker.terminated).toBe(true)

        await engine.start()
        expect(englishWorker.messages.find((message) => message.type === 'start')).toMatchObject({
            language: 'en',
            arabicFieldHints: undefined,
        })
        await engine.cancel()

        // Regional English resolves to the same English bundle and should not
        // trigger a download or worker rebuild.
        await engine.loadModel('en-US')
        expect(FakeWorker.instances).toHaveLength(2)

        await engine.loadModel('ar-XX')
        const arabicAgain = FakeWorker.instances[2]
        await engine.start()
        expect(arabicAgain.messages.find((message) => message.type === 'start')).toMatchObject({
            language: 'ar',
            arabicFieldHints: ['السعر', 'الكمية'],
        })
        await engine.cancel()
        await engine.dispose()
    })

    it('keeps the current model usable when a language download fails', async () => {
        vi.stubGlobal('Worker', FakeWorker)
        vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:voice'), revokeObjectURL: vi.fn() })
        vi.stubGlobal(
            'Blob',
            class {
                constructor(public parts: unknown[]) {}
            },
        )
        const failedManager = {
            resolve: multilingualManager.resolve,
            load: vi.fn(
                async (
                    language: string,
                    options: { onProgress: (loaded: number, total: number) => void },
                ) => {
                    if (language.toLowerCase().startsWith('en')) throw new Error('English model unavailable')
                    return loadAssets(language, options)
                },
            ),
        }
        const engine = new TinyAsrEngine(failedManager)
        await engine.initialize({
            signal: new AbortController().signal,
            cache: true,
            onProgress: vi.fn(),
            onPartial: vi.fn(),
        })
        await engine.loadModel('ar')
        const arabicWorker = FakeWorker.instances[0]

        await expect(engine.loadModel('en')).rejects.toThrow('English model unavailable')
        expect(arabicWorker.terminated).toBe(false)

        await engine.start()
        expect(arabicWorker.messages.find((message) => message.type === 'start')?.language).toBe('ar')
        await engine.cancel()
        await engine.dispose()
    })

    it('rejects a model switch during an active recording', async () => {
        vi.stubGlobal('Worker', FakeWorker)
        vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:voice'), revokeObjectURL: vi.fn() })
        vi.stubGlobal(
            'Blob',
            class {
                constructor(public parts: unknown[]) {}
            },
        )
        const engine = new TinyAsrEngine(multilingualManager)
        await engine.initialize({
            signal: new AbortController().signal,
            cache: true,
            onProgress: vi.fn(),
            onPartial: vi.fn(),
        })
        await engine.loadModel('ar')
        await engine.start()

        await expect(engine.loadModel('en')).rejects.toMatchObject({
            name: 'conflict',
        })
        expect(FakeWorker.instances).toHaveLength(1)
        await engine.cancel()
        await engine.dispose()
    })

    it('cancels a superseded model load before its late assets can replace the worker', async () => {
        vi.stubGlobal('Worker', FakeWorker)
        vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:voice'), revokeObjectURL: vi.fn() })
        vi.stubGlobal(
            'Blob',
            class {
                constructor(public parts: unknown[]) {}
            },
        )
        let resolveArabic: ((assets: TestAssets) => void) | undefined
        let resolveEnglish: ((assets: TestAssets) => void) | undefined
        const delayedManager = {
            resolve: multilingualManager.resolve,
            load: vi.fn(
                (language: string) =>
                    new Promise<TestAssets>((resolve) => {
                        if (language.toLowerCase().startsWith('en')) resolveEnglish = resolve
                        else resolveArabic = resolve
                    }),
            ),
        }
        const engine = new TinyAsrEngine(delayedManager)
        await engine.initialize({
            signal: new AbortController().signal,
            cache: true,
            onProgress: vi.fn(),
            onPartial: vi.fn(),
        })

        const arabicLoad = engine.loadModel('ar').catch((error) => error)
        await vi.waitFor(() => expect(resolveArabic).toBeDefined())
        const englishLoad = engine.loadModel('en')
        await vi.waitFor(() => expect(resolveEnglish).toBeDefined())
        resolveEnglish!(freshAssets())
        await expect(englishLoad).resolves.toBeUndefined()
        resolveArabic!(freshAssets())
        await expect(arabicLoad).resolves.toMatchObject({ name: 'cancelled' })
        expect(FakeWorker.instances).toHaveLength(1)

        await engine.start()
        expect(FakeWorker.instances[0].messages.find((message) => message.type === 'start')?.language).toBe('en')
        await engine.cancel()
        await engine.dispose()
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

    it.each(['error', 'messageerror'] as const)(
        'rebuilds after a %s and reloads fresh assets',
        async (failure) => {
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
            const failedWorker = FakeWorker.instances[0]
            await engine.start()
            await engine.cancel()

            if (failure === 'error') failedWorker.fail()
            else failedWorker.failMessage()
            await vi.waitFor(() => expect(failedWorker.terminated).toBe(true))

            await expect(engine.start()).rejects.toMatchObject({ name: 'modelMissing' })
            await engine.loadModel('ar')
            expect(loadAssets).toHaveBeenCalledTimes(2)
            expect(FakeWorker.instances).toHaveLength(2)
            await engine.start()
            await engine.cancel()
            await engine.dispose()
        },
    )

    it('ignores replies from a replaced worker', async () => {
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
        const oldWorker = FakeWorker.instances[0]
        const staleHandler = oldWorker.onmessage
        oldWorker.fail()
        await vi.waitFor(() => expect(oldWorker.terminated).toBe(true))
        await engine.loadModel('ar')
        const newWorker = FakeWorker.instances[1]
        newWorker.stalled.add('start')
        const starting = engine.start()
        const requestId = newWorker.messages.find((message) => message.type === 'start')?.requestId
        expect(requestId).toBeDefined()
        staleHandler?.({ data: { type: 'started', requestId } } as MessageEvent)
        await Promise.resolve()
        expect(newWorker.messages.filter((message) => message.type === 'start')).toHaveLength(1)

        newWorker.stalled.delete('start')
        newWorker.postMessage({ type: 'start', requestId: requestId! })
        await expect(starting).resolves.toBeUndefined()
        await engine.cancel()
        await engine.dispose()
    })

    it('disposes a worker when posting a request fails', async () => {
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
        const worker = FakeWorker.instances[0]
        worker.throws.add('start')
        const starting = engine.start().catch((error) => error)
        await expect(starting).resolves.toMatchObject({ message: 'post failed' })
        expect(worker.terminated).toBe(true)
        await expect(engine.start()).rejects.toMatchObject({ name: 'modelMissing' })
        await engine.dispose()
    })

    it('cannot outlive disposal in the gap between asset resolution and worker creation', async () => {
        vi.stubGlobal('Worker', FakeWorker)
        const engine = new TinyAsrEngine(manager)
        await engine.initialize({
            signal: new AbortController().signal,
            cache: true,
            onProgress: vi.fn(),
            onPartial: vi.fn(),
        })
        const loading = engine.loadModel('ar').catch((error) => error)
        await Promise.resolve()
        await engine.dispose()
        await expect(loading).resolves.toMatchObject({ name: 'cancelled' })
        expect(FakeWorker.instances.every((worker) => worker.terminated)).toBe(true)
        expect(engine.workletUrl).toBe('')
    })

    it('does not revive a worker after disposal during initialization', async () => {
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
        FakeWorker.defaultStalled.add('init')
        const loading = engine.loadModel('ar').catch((error) => error)
        await vi.waitFor(() => expect(FakeWorker.instances).toHaveLength(1))
        const worker = FakeWorker.instances[0]
        await engine.dispose()
        await expect(loading).resolves.toMatchObject({ name: 'cancelled' })
        expect(worker.terminated).toBe(true)
        expect(engine.workletUrl).toBe('')
    })

    it('terminates a stalled worker request and can recover after the timeout', async () => {
        vi.useFakeTimers()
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
        const stalledWorker = FakeWorker.instances[0]
        stalledWorker.stalled.add('start')
        const starting = engine.start().catch((error) => error)
        await vi.advanceTimersByTimeAsync(5_000)
        await expect(starting).resolves.toMatchObject({ name: 'workerTimeout' })
        expect(stalledWorker.terminated).toBe(true)

        await engine.loadModel('ar')
        expect(FakeWorker.instances).toHaveLength(2)
        await engine.start()
        await engine.cancel()
        await engine.dispose()
    })

    it('bounds cancellation when the worker does not acknowledge it', async () => {
        vi.useFakeTimers()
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
        const worker = FakeWorker.instances[0]
        worker.stalled.add('cancel')
        const cancelling = engine.cancel()
        await vi.advanceTimersByTimeAsync(5_000)
        await expect(cancelling).resolves.toBeUndefined()
        expect(worker.terminated).toBe(true)

        await engine.loadModel('ar')
        expect(FakeWorker.instances).toHaveLength(2)
        await engine.dispose()
    })
})

it('forwards an external abort while the model is being loaded', async () => {
    const controller = new AbortController()
    const engine = new TinyAsrEngine(manager)
    await engine.initialize({ signal: controller.signal, cache: true, onProgress: vi.fn(), onPartial: vi.fn() })
    const loading = engine.loadModel('ar')
    controller.abort()
    await expect(loading).rejects.toMatchObject({name: 'cancelled'})
    expect(loadAssets.mock.calls[0][1]).toMatchObject({signal: {aborted: true}})
    expect(FakeWorker.instances).toHaveLength(0)
    await engine.dispose()
})
