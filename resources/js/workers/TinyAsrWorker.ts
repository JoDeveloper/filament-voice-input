import { TinyAsrRuntime } from '../engines/TinyAsrRuntime'
import type { RecognitionEvent } from '../engines/TinyAsrRuntime'

type Message = {
    type: 'init' | 'start' | 'audio' | 'stop' | 'detect' | 'section' | 'cancel' | 'dispose'
    requestId: number
    wasm?: ArrayBuffer
    model?: ArrayBuffer
    vad?: ArrayBuffer
    lid?: ArrayBuffer
    language?: string
    arabicFieldHints?: string[]
    numericForm?: boolean
    samples?: ArrayBuffer
}

type WorkerScope = {
    onmessage: ((event: MessageEvent<Message>) => void) | null
    postMessage(message: unknown): void
}

const scope = globalThis as unknown as WorkerScope
let runtime: TinyAsrRuntime | null = null

function asError(error: unknown, fallback = 'processingFailed'): { code: string; message: string } {
    const message = error instanceof Error ? error.message : String(error)
    const code = error instanceof Error && error.name && error.name !== 'Error' ? error.name : fallback
    return { code, message }
}

async function decompress(bytes: ArrayBuffer): Promise<ArrayBuffer> {
    const view = new Uint8Array(bytes)
    if (view[0] !== 0x1f || view[1] !== 0x8b) return bytes
    if (typeof DecompressionStream === 'undefined') throw new Error('compressionUnsupported')
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
    return new Response(stream).arrayBuffer()
}

function send(type: string, requestId: number, payload: Record<string, unknown> = {}): void {
    scope.postMessage({ type, requestId, ...payload })
}

scope.onmessage = async ({ data }) => {
    try {
        if (data.type === 'init') {
            runtime?.dispose()
            const [model, vad, lid] = await Promise.all([
                decompress(data.model as ArrayBuffer),
                decompress(data.vad as ArrayBuffer),
                data.lid ? decompress(data.lid) : undefined,
            ])
            runtime = new TinyAsrRuntime(
                new Uint8Array(data.wasm as ArrayBuffer),
                new Uint8Array(model),
                new Uint8Array(vad),
                lid ? new Uint8Array(lid) : undefined,
            )
            send('ready', data.requestId)
            return
        }
        if (!runtime) throw new Error('modelMissing')
        if (data.type === 'start') {
            runtime.start(data.language ?? 'ar', data.arabicFieldHints, data.numericForm)
            send('started', data.requestId)
        } else if (data.type === 'audio') {
            const samples = new Float32Array(data.samples as ArrayBuffer)
            try {
                send('events', data.requestId, { events: runtime.push(samples) })
            } finally {
                samples.fill(0)
            }
        } else if (data.type === 'detect' || data.type === 'section') {
            const samples = new Float32Array(data.samples as ArrayBuffer)
            try {
                const result = data.type === 'detect'
                    ? { language: runtime.detect(samples) }
                    : { text: runtime.decodeSection(samples, data.language ?? '') }
                send(data.type, data.requestId, result)
            } finally {
                samples.fill(0)
            }
        } else if (data.type === 'stop') {
            const events = runtime.finish()
            send('stopped', data.requestId, { events })
        } else if (data.type === 'cancel') {
            runtime.cancel()
            send('cancelled', data.requestId)
        } else if (data.type === 'dispose') {
            runtime.dispose()
            runtime = null
            send('disposed', data.requestId)
        }
    } catch (error) {
        send('error', data.requestId, { error: asError(error) })
    }
}

export type TinyAsrWorkerEvent = RecognitionEvent
