import type { ModelManager } from '../models/ModelManager'
import type { EngineOptions, SpeechEngine } from '../types'
import type { RecognitionEvent } from './TinyAsrRuntime'
import { TranscriptManager } from './TranscriptManager'

type AssetBuffers = Record<'wasm' | 'worker' | 'worklet' | 'model' | 'vad', ArrayBuffer>

interface WorkerMessage {
    type: string
    requestId?: number
    events?: RecognitionEvent[]
    error?: { code?: string; message?: string }
}

interface PendingRequest {
    resolve: (message: WorkerMessage) => void
    reject: (error: Error) => void
    timeout: ReturnType<typeof setTimeout>
}

interface WorkerLike {
    onmessage: ((event: MessageEvent<WorkerMessage>) => void) | null
    onerror: ((event: ErrorEvent) => void) | null
    onmessageerror: ((event: MessageEvent) => void) | null
    postMessage(message: unknown, transfer?: Transferable[]): void
    terminate(): void
}

interface ModelManagerLike {
    resolve(language: string): { id: string; language: string; model: unknown }
    load(
        language: string,
        options: {
            cache: boolean
            signal: AbortSignal
            onProgress: (loaded: number, total: number) => void
            force?: boolean
        },
    ): Promise<AssetBuffers>
}

const isAbortError = (error: unknown): boolean =>
    error instanceof DOMException
        ? error.name === 'AbortError'
        : error instanceof Error && error.name === 'AbortError'

function errorWithCode(code: string, message?: string): Error {
    const error = new Error(message ?? code)
    error.name = code
    return error
}

/**
 * TinyASR's browser boundary. The recognizer itself lives in a worker so a
 * model load or decode cannot block Filament's main thread.
 */
export class TinyAsrEngine implements SpeechEngine {
    private readonly manager: ModelManagerLike
    private readonly transcript = new TranscriptManager()
    private worker: WorkerLike | null = null
    private workerUrl: string | null = null
    private _workletUrl = ''
    private pending = new Map<number, PendingRequest>()
    private nextRequestId = 1
    private initialized = false
    private disposed = false
    private active = false
    private language = 'ar'
    private assets: AssetBuffers | null = null
    private options: EngineOptions | null = null
    private loadAbort: AbortController | null = null
    private loadedModelKey: string | null = null
    private loadedCache: boolean | null = null

    constructor(manager: ModelManager | ModelManagerLike) {
        this.manager = manager as ModelManagerLike
    }

    get workletUrl(): string {
        return this._workletUrl
    }

    get transcriptText(): string {
        return this.transcript.text
    }

    get finalTranscript(): string {
        return this.transcript.finalText
    }

    async initialize(options: EngineOptions): Promise<void> {
        if (this.disposed) throw errorWithCode('disposed')
        this.options = options
        this.initialized = true
        if (options.signal.aborted) throw errorWithCode('cancelled')
    }

    async loadModel(language: string): Promise<void> {
        if (this.disposed) throw errorWithCode('disposed')
        if (!this.initialized || !this.options) throw errorWithCode('notInitialized')
        if (this.loadAbort) this.loadAbort.abort()
        const signal = this.options.signal
        if (signal.aborted) throw errorWithCode('cancelled')

        const resolved = this.manager.resolve(language)
        this.language = resolved.language
        const cache = this.options.cache !== false
        const modelKey = `${resolved.id}@${(resolved.model as { version?: string }).version ?? ''}`
        if (this.worker && this.assets && this.loadedModelKey === modelKey && this.loadedCache === cache) return
        this.loadAbort = new AbortController()
        const abort = this.loadAbort
        const forwardAbort = () => abort.abort()
        signal.addEventListener('abort', forwardAbort, { once: true })
        try {
            const loaded = await this.manager.load(language, {
                cache,
                signal: abort.signal,
                onProgress: (done, total) => this.options?.onProgress(done, total),
            })
            if (signal.aborted || abort.signal.aborted || this.disposed) throw errorWithCode('cancelled')
            await this.rebuildWorker(loaded)
            this.assets = loaded
            this.loadedModelKey = modelKey
            this.loadedCache = cache
        } catch (error) {
            if (isAbortError(error) || signal.aborted || abort.signal.aborted) throw errorWithCode('cancelled')
            throw error
        } finally {
            signal.removeEventListener('abort', forwardAbort)
            if (this.loadAbort === abort) this.loadAbort = null
        }
    }

    async start(): Promise<void> {
        if (!this.worker || !this.assets) throw errorWithCode('modelMissing')
        if (this.active) throw errorWithCode('alreadyStarted')
        this.transcript.reset()
        await this.request('start', { language: this.language })
        this.active = true
    }

    async acceptAudio(samples: Float32Array): Promise<void> {
        if (!this.active || !this.worker) throw errorWithCode('notStarted')
        if (!samples.length) return
        // Never transfer a caller-owned view. AudioWorklet callers commonly
        // reuse a buffer after this promise resolves.
        const copy = new Float32Array(samples)
        const response = await this.request('audio', { samples: copy.buffer }, [copy.buffer])
        this.applyEvents(response.events ?? [])
    }

    async stop(): Promise<{ text: string }> {
        if (!this.active || !this.worker) return { text: '' }
        const response = await this.request('stop')
        this.applyEvents(response.events ?? [])
        this.active = false
        const text = this.transcript.finalText
        this.transcript.reset()
        this.options = null
        return { text }
    }

    async cancel(): Promise<void> {
        if (!this.worker) return
        if (this.active) {
            try {
                await this.request('cancel')
            } finally {
                this.active = false
                this.transcript.reset()
            }
        } else {
            this.transcript.reset()
        }
    }

    async dispose(): Promise<void> {
        if (this.disposed) return
        this.disposed = true
        this.loadAbort?.abort()
        this.loadAbort = null
        this.active = false
        this.rejectPending(errorWithCode('disposed'))
        if (this.worker) {
            try {
                this.worker.postMessage({ type: 'dispose', requestId: this.nextRequestId++ })
            } catch {
                // A worker can already be gone after a browser navigation.
            }
            this.worker.terminate()
            this.worker = null
        }
        if (this.workerUrl && typeof URL !== 'undefined') URL.revokeObjectURL(this.workerUrl)
        if (this._workletUrl && typeof URL !== 'undefined') URL.revokeObjectURL(this._workletUrl)
        this.workerUrl = null
        this._workletUrl = ''
        this.assets = null
        this.loadedModelKey = null
        this.loadedCache = null
        this.transcript.reset()
    }

    private applyEvents(events: readonly RecognitionEvent[]): void {
        if (!events.length) return
        const previous = this.transcript.text
        const text = this.transcript.applyAll(events)
        if (text !== previous) this.options?.onPartial(text)
    }

    private async rebuildWorker(assets: AssetBuffers): Promise<void> {
        await this.disposeWorker()
        if (typeof Worker === 'undefined') throw errorWithCode('browserUnsupported')
        if (typeof URL === 'undefined' || typeof Blob === 'undefined' || !URL.createObjectURL) {
            throw errorWithCode('browserUnsupported')
        }
        const workerBlob = new Blob([assets.worker], { type: 'text/javascript' })
        this.workerUrl = URL.createObjectURL(workerBlob)
        const worker = new Worker(this.workerUrl, { type: 'module' }) as unknown as WorkerLike
        this.worker = worker
        worker.onmessage = (event) => this.handleWorkerMessage(event.data)
        worker.onerror = (event) => this.failWorker(errorWithCode('workerFailed', event.message))
        worker.onmessageerror = () => this.failWorker(errorWithCode('workerMessageFailed'))
        try {
            await this.request(
                'init',
                {
                    wasm: assets.wasm,
                    model: assets.model,
                    vad: assets.vad,
                },
                [assets.wasm, assets.model, assets.vad],
            )
            this._workletUrl = URL.createObjectURL(new Blob([assets.worklet], { type: 'text/javascript' }))
        } catch (error) {
            await this.disposeWorker()
            throw error
        }
    }

    private async disposeWorker(): Promise<void> {
        this.rejectPending(errorWithCode('replaced'))
        if (this.worker) this.worker.terminate()
        if (this.workerUrl && typeof URL !== 'undefined') URL.revokeObjectURL(this.workerUrl)
        if (this._workletUrl && typeof URL !== 'undefined') URL.revokeObjectURL(this._workletUrl)
        this.worker = null
        this.workerUrl = null
        this._workletUrl = ''
        this.active = false
    }

    private request(
        type: string,
        data: Record<string, unknown> = {},
        transfer: Transferable[] = [],
        timeoutMs = 120_000,
    ): Promise<WorkerMessage> {
        if (!this.worker) return Promise.reject(errorWithCode('workerUnavailable'))
        const requestId = this.nextRequestId++
        return new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                this.pending.delete(requestId)
                reject(errorWithCode('workerTimeout'))
            }, timeoutMs)
            this.pending.set(requestId, { resolve, reject, timeout })
            try {
                this.worker?.postMessage({ type, requestId, ...data }, transfer)
            } catch (error) {
                clearTimeout(timeout)
                this.pending.delete(requestId)
                reject(error instanceof Error ? error : errorWithCode('workerMessageFailed'))
            }
        })
    }

    private handleWorkerMessage(message: WorkerMessage): void {
        const id = message.requestId
        if (typeof id !== 'number') return
        const pending = this.pending.get(id)
        if (!pending) return
        this.pending.delete(id)
        clearTimeout(pending.timeout)
        if (message.type === 'error') {
            pending.reject(errorWithCode(message.error?.code ?? 'processingFailed', message.error?.message))
        } else {
            pending.resolve(message)
        }
    }

    private failWorker(error: Error): void {
        this.active = false
        this.rejectPending(error)
    }

    private rejectPending(error: Error): void {
        const pending = [...this.pending.values()]
        this.pending.clear()
        for (const request of pending) {
            clearTimeout(request.timeout)
            request.reject(error)
        }
    }
}
