import { gunzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { arabicFieldContext, IdentifierWindow, TinyAsrRuntime } from '../../resources/js/engines/TinyAsrRuntime'
import { TranscriptManager } from '../../resources/js/engines/TranscriptManager'
import { TinyAsrEngine } from '../../resources/js/engines/TinyAsrEngine'

const root = process.cwd()
const asset = (name: string) => readFileSync(resolve(root, '.work/tinyasr-assets', name))
const fixture = readFileSync(resolve(root, 'tests/Fixtures/audio/arabic_cc0_almais_16khz.wav'))

function fixtureSamples(bytes: Buffer): Float32Array {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    let offset = 12
    let dataOffset = -1
    let dataLength = 0
    let channels = 0
    let rate = 0
    while (offset + 8 <= view.byteLength) {
        const kind = view.getUint32(offset, false)
        const size = view.getUint32(offset + 4, true)
        offset += 8
        if (kind === 0x666d7420 && size >= 16) {
            expect(view.getUint16(offset, true)).toBe(1)
            channels = view.getUint16(offset + 2, true)
            rate = view.getUint32(offset + 4, true)
            expect(view.getUint16(offset + 14, true)).toBe(16)
        }
        if (kind === 0x64617461) {
            dataOffset = offset
            dataLength = size
            break
        }
        offset += size + (size & 1)
    }
    expect([channels, rate, dataOffset]).toEqual([1, 16000, expect.any(Number)])
    const samples = new Float32Array(Math.floor(dataLength / 2))
    for (let index = 0; index < samples.length; index++)
        samples[index] = view.getInt16(dataOffset + index * 2, true) / 32768
    return samples
}

function createRuntime(model = 'ar.tzf.gz'): TinyAsrRuntime {
    return new TinyAsrRuntime(
        new Uint8Array(asset('tinyasr.wasm')),
        new Uint8Array(gunzipSync(asset(model))),
        new Uint8Array(gunzipSync(asset('silero_vad.onnx.gz'))),
    )
}

function textFromEvents(events: ReturnType<TinyAsrRuntime['push']>): string {
    const words = events.flatMap((event) =>
        event.type === 'commit' || event.type === 'replace' ? event.words : [],
    )
    return words.map((word, index) => (index && !word.join ? ' ' : '') + word.text).join('')
}

describe('Arabic numeric field vocabulary', () => {
    it('includes attached conjunctions and ignores non-Arabic labels and numbers', () => {
        expect(arabicFieldContext(['Price', 'السعر', 'سعر', 'بسعر', 'الكمية', 'كمية', 'السعر', '٢٣'])).toBe(
            'السعر والسعر سعر وسعر بسعر وبسعر الكمية والكمية كمية وكمية',
        )
        expect(arabicFieldContext(['Price', 'Quantity'])).toBe('')
        expect(arabicFieldContext()).toBe('')
    })

    it('keeps multi-word hints bounded', () => {
        expect(arabicFieldContext(['سعر البيع'])).toBe('سعر وسعر البيع والبيع')
        const labels = Array.from({ length: 40 }, (_, i) => 'س'.repeat(i + 1))
        expect(arabicFieldContext(labels).split(' ')).toHaveLength(32)
    })
})

describe('short English values', () => {
    it('retries a missed short word at a slower speed and clears both working buffers', () => {
        const runtime = Object.create(TinyAsrRuntime.prototype) as TinyAsrRuntime
        const buffers: Float32Array[] = []
        const durations: number[] = []
        const decode = vi.fn((samples: Float32Array) => {
            buffers.push(samples)
            durations.push(samples.filter((n) => n !== 0).length)
            return durations.length === 2 ? 'Apple.' : ''
        })
        Object.assign(runtime, { decodeShortPhrase: decode })
        const clip = new Float32Array(6400).fill(0.25)
        expect(runtime.decodeSection(clip, 'en')).toBe('Apple')
        expect(durations[0]).toBe(clip.length)
        expect(durations[1]).toBeGreaterThan(clip.length)
        expect(buffers.every((buf) => buf.every((n) => n === 0))).toBe(true)
        expect(clip.every((n) => n === 0.25)).toBe(true)
    })
})

describe('TinyAsrRuntime against pinned speech assets', { timeout: 45000 }, () => {
    it('keeps a second English reading for numeric forms and returns to ordinary decoding on reuse', () => {
        const runtime = createRuntime('en-ru-uk.tzf.gz')
        const api = runtime['api']
        const createSession = vi.fn(api.tinyasr_session_new)
        Object.assign(runtime, { api: { ...api, tinyasr_session_new: createSession } })
        const audio = fixtureSamples(readFileSync(resolve(root, 'tests/Fixtures/audio/english_cc0_available_16khz.wav')))
        try {
            for (const numeric of [true, false]) {
                runtime.start('en', undefined, numeric)
                expect(createSession.mock.calls.at(-1)?.[3]).toBe(numeric ? 2 : 1)
                expect(textFromEvents([...runtime.push(audio), ...runtime.finish()])).toMatch(/^available[.!]*$/i)
            }
        } finally {
            runtime.dispose()
        }
    })

    it('detects and decodes a short English value with the verified language model', () => {
        const runtime = new TinyAsrRuntime(
            new Uint8Array(asset('tinyasr.wasm')),
            gunzipSync(asset('en-ru-uk.tzf.gz')),
            gunzipSync(asset('silero_vad.onnx.gz')),
            gunzipSync(asset('tinylid.bin.gz')),
        )
        const english = fixtureSamples(readFileSync(resolve(root, 'tests/Fixtures/audio/english_cc0_available_16khz.wav')))
        try {
            const transcript = new TranscriptManager()
            runtime.start('en')
            const middle = Math.floor(english.length / 2)
            transcript.applyAll(runtime.push(english.subarray(0, middle)))
            expect(() => runtime.decodeSection(english, 'ar')).toThrow('conflict')
            expect(runtime.detect(english)).toBe('en')
            expect(runtime.decodeSection(english, 'en')).toMatch(/^available$/i)
            expect(runtime.detect(fixtureSamples(fixture))).not.toBe('en')
            expect(runtime.detect(english.subarray(0, 100))).toBeUndefined()
            transcript.applyAll(runtime.push(english.subarray(middle)))
            transcript.applyAll(runtime.finish())
            expect(transcript.finalText).toMatch(/^available[.!]*$/i)
        } finally {
            runtime.dispose()
        }
    })

    it.each([
        ['available', /^available[.!]*$/i],
        ['conquered', /^i came,? i saw,? i conquered[.!]*$/i],
    ] as const)(
        'streams real English (%s) without retaining or re-decoding audio for Arabic identifiers',
        (clip, expected) => {
            const registry = JSON.parse(readFileSync(resolve(root, 'resources/models.json'), 'utf8'))
            const runtime = createRuntime(registry.models.en.model.file)
            const samples = fixtureSamples(
                readFileSync(resolve(root, `tests/Fixtures/audio/english_cc0_${clip}_16khz.wav`)),
            )
            const inspect = vi.spyOn(IdentifierWindow.prototype, 'inspect')
            const append = vi.spyOn(IdentifierWindow.prototype, 'append')
            const transcript = new TranscriptManager()
            try {
                runtime.start('en')
                for (let at = 0; at < samples.length; at += 640) {
                    transcript.applyAll(runtime.push(samples.subarray(at, at + 640)))
                }
                transcript.applyAll(runtime.finish())
                expect(transcript.finalText).toMatch(expected)
                for (const word of transcript.committedWords) {
                    expect(word.start).toBeGreaterThanOrEqual(0)
                    expect(word.end).toBeLessThanOrEqual(samples.length / 16000 + 0.04)
                }
                expect(append).not.toHaveBeenCalled()
                expect(inspect).not.toHaveBeenCalled()
            } finally {
                inspect.mockRestore()
                append.mockRestore()
                runtime.dispose()
            }
        },
    )

    it('loads the ABI, streams 640-sample chunks and produces a final Arabic event', () => {
        const runtime = createRuntime()
        const initialMemory = runtime.memoryBytes
        const samples = fixtureSamples(fixture)
        const events = [] as ReturnType<TinyAsrRuntime['push']>
        runtime.start('ar')
        for (let offset = 0; offset < samples.length; offset += 640) {
            events.push(...runtime.push(samples.slice(offset, Math.min(offset + 640, samples.length))))
        }
        events.push(...runtime.finish())
        expect(runtime.memoryBytes).toBeGreaterThanOrEqual(initialMemory)
        expect(events.length).toBeGreaterThan(0)
        expect(events.some((event) => event.type === 'commit' || event.type === 'replace')).toBe(true)
        expect(textFromEvents(events)).toMatch(/\p{Script=Arabic}/u)
        runtime.dispose()
    })

    it('can finish and restart an Arabic decode without stale state', () => {
        const runtime = createRuntime()
        const samples = fixtureSamples(fixture)
        const inspect = vi
            .spyOn(IdentifierWindow.prototype, 'inspect')
            .mockImplementationOnce((_, decode) => {
                expect(decode(samples)).toMatch(/الميس/)
            })
        try {
            runtime.start('ar')
            const events = [...runtime.push(samples), ...runtime.finish()]
            expect(textFromEvents(events)).toMatch(/الميس/)
            expect(inspect).toHaveBeenCalled()
            runtime.start('ar')
            expect(textFromEvents([...runtime.push(samples), ...runtime.finish()])).toMatch(/الميس/)
        } finally {
            inspect.mockRestore()
            runtime.dispose()
        }
    })

    it('supports reset, cancel, finish and disposal without stale sessions', () => {
        const runtime = createRuntime()
        runtime.start('ar')
        runtime.push(fixtureSamples(fixture).slice(0, 640))
        runtime.cancel()
        expect(() => runtime.start('ar')).not.toThrow()
        runtime.cancel()
        runtime.start('ar')
        runtime.finish()
        expect(() => runtime.start('ar')).not.toThrow()
        runtime.dispose()
        expect(() => runtime.start('ar')).toThrow()
    })

    it('rejects an invalid language and a second session while preserving the model', () => {
        const runtime = createRuntime()
        expect(() => runtime.start('ar-XX')).toThrow()
        expect(() => runtime.start('ar')).not.toThrow()
        expect(() => runtime.start('ar')).toThrow()
        runtime.cancel()
        expect(() => runtime.start('ar')).not.toThrow()
        runtime.dispose()
    })
})

describe('TranscriptManager state', () => {
    it('exposes provisional text and committed words independently', () => {
        const manager = new TranscriptManager()
        manager.apply({
            type: 'partial',
            open: [{ text: 'ألف' }],
            tail: [{ text: 'باء' }],
        })
        expect(manager.provisionalText).toBe('ألف باء')
        expect(manager.committedText).toBe('')
        expect(manager.committedWords).toHaveLength(0)
        manager.apply({ type: 'commit', words: [{ text: 'ألف' }] })
        expect(manager.provisionalText).toBe('')
        expect(manager.committedWords).toEqual([{ text: 'ألف' }])
        manager.apply({ type: 'replace', words: [{ text: 'جيم' }] })
        expect(manager.committedWords).toEqual([{ text: 'جيم' }])
    })
})

describe('TinyAsrWorker message boundary', { timeout: 45000 }, () => {
    afterEach(() => {
        vi.unstubAllGlobals()
    })

    it('accepts init, start, audio, stop, cancel and dispose through a stub scope', async () => {
        const messages: Array<Record<string, unknown>> = []
        vi.stubGlobal('postMessage', (message: Record<string, unknown>) => messages.push(message))
        vi.stubGlobal('onmessage', undefined)
        await import('../../resources/js/workers/TinyAsrWorker')
        const handler = (
            globalThis as unknown as {
                onmessage: (event: MessageEvent) => Promise<void>
            }
        ).onmessage
        const wasm = new Uint8Array(asset('tinyasr.wasm')).buffer
        const model = new Uint8Array(asset('ar.tzf.gz')).buffer
        const vad = new Uint8Array(asset('silero_vad.onnx.gz')).buffer
        await handler({
            data: { type: 'init', requestId: 1, wasm, model, vad },
        } as MessageEvent)
        expect(messages.at(-1)).toMatchObject({ type: 'ready', requestId: 1 })
        await handler({
            data: { type: 'start', requestId: 2, language: 'ar', arabicFieldHints: ['السعر', 'الكمية'] },
        } as MessageEvent)
        expect(messages.at(-1)).toMatchObject({ type: 'started', requestId: 2 })
        const samples = fixtureSamples(fixture)
        const pcm = samples.buffer.slice(samples.byteOffset, samples.byteOffset + samples.byteLength)
        await handler({
            data: { type: 'audio', requestId: 3, samples: pcm },
        } as MessageEvent)
        expect(messages.at(-1)).toMatchObject({ type: 'events', requestId: 3 })
        await handler({ data: { type: 'stop', requestId: 4 } } as MessageEvent)
        expect(messages.at(-1)).toMatchObject({ type: 'stopped', requestId: 4 })
        await handler({
            data: { type: 'start', requestId: 5, language: 'ar' },
        } as MessageEvent)
        await handler({ data: { type: 'cancel', requestId: 6 } } as MessageEvent)
        expect(messages.at(-1)).toMatchObject({ type: 'cancelled', requestId: 6 })
        await handler({ data: { type: 'dispose', requestId: 7 } } as MessageEvent)
        expect(messages.at(-1)).toMatchObject({ type: 'disposed', requestId: 7 })
        await handler({ data: { type: 'start', requestId: 8, language: 'ar' } } as MessageEvent)
        expect(messages.at(-1)).toMatchObject({
            type: 'error',
            requestId: 8,
            error: { code: 'processingFailed', message: 'modelMissing' },
        })
    })
})

describe('TinyAsrEngine worker post and terminate contract', () => {
    class ControlledWorker {
        static instances: ControlledWorker[] = []
        onmessage: ((event: MessageEvent) => void) | null = null
        onerror: ((event: ErrorEvent) => void) | null = null
        onmessageerror: ((event: MessageEvent) => void) | null = null
        messages: Array<{ type: string; requestId: number }> = []
        terminated = false
        constructor() {
            ControlledWorker.instances.push(this)
        }
        postMessage(message: { type: string; requestId: number }) {
            this.messages.push(message)
            const events =
                message.type === 'audio'
                    ? [{ type: 'partial', open: [{ text: 'اختبار' }], tail: [] }]
                    : message.type === 'stop'
                      ? [{ type: 'commit', words: [{ text: 'اختبار' }] }]
                      : []
            const replyType = (
                {
                    init: 'ready',
                    start: 'started',
                    audio: 'events',
                    stop: 'stopped',
                    cancel: 'cancelled',
                    dispose: 'disposed',
                } as Record<string, string>
            )[message.type]
            queueMicrotask(() =>
                this.onmessage?.({
                    data: { type: replyType, requestId: message.requestId, events },
                } as MessageEvent),
            )
        }
        terminate() {
            this.terminated = true
        }
    }

    it('posts lifecycle commands, preserves audio ownership and terminates', async () => {
        vi.stubGlobal('Worker', ControlledWorker)
        vi.stubGlobal('URL', {
            createObjectURL: vi.fn(() => 'blob:test'),
            revokeObjectURL: vi.fn(),
        })
        vi.stubGlobal(
            'Blob',
            class {
                constructor(public parts: unknown[]) {}
            },
        )
        const manager = {
            resolve: () => ({ id: 'ar', language: 'ar', model: { version: 'test' } }),
            load: async () => ({
                wasm: new ArrayBuffer(1),
                worker: new ArrayBuffer(1),
                worklet: new ArrayBuffer(1),
                model: new ArrayBuffer(1),
                vad: new ArrayBuffer(1),
            }),
        }
        const engine = new TinyAsrEngine(manager)
        await engine.initialize({
            signal: new AbortController().signal,
            cache: true,
            onProgress: vi.fn(),
            onPartial: vi.fn(),
        })
        await engine.loadModel('ar-XX')
        await engine.start()
        const input = new Float32Array([1, 2])
        await engine.acceptAudio(input)
        expect([...input]).toEqual([1, 2])
        expect(ControlledWorker.instances[0].messages.map((message) => message.type)).toEqual([
            'init',
            'start',
            'audio',
        ])
        expect((await engine.stop()).text).toBe('اختبار')
        await engine.dispose()
        expect(ControlledWorker.instances[0].terminated).toBe(true)
    })
})
