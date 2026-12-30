import type { ModelManager } from '../models/ModelManager'
import type { EngineOptions, SpeechEngine } from '../types'
import type { RecognitionEvent, Word } from './TinyAsrRuntime'
import { TranscriptManager } from './TranscriptManager'

type AssetBuffers = Record<'wasm' | 'worker' | 'worklet' | 'model' | 'vad', ArrayBuffer> & { lid?: ArrayBuffer }

const INIT_TIMEOUT_MS = 120_000
const START_TIMEOUT_MS = 5_000
const AUDIO_TIMEOUT_MS = 10_000
const STOP_TIMEOUT_MS = 30_000
const CANCEL_TIMEOUT_MS = 5_000

interface WorkerMessage {
    type: string
    requestId?: number
    events?: RecognitionEvent[]
    language?: 'en' | 'ar'
    text?: string
    error?: { code?: string; message?: string }
}

interface PendingRequest {
    resolve: (message: WorkerMessage) => void
    reject: (error: Error) => void
    timeout: ReturnType<typeof setTimeout>
    worker: WorkerLike
    generation: number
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
    private workerGeneration = 0
    private initialized = false
    private disposed = false
    private active = false
    private loadingModel = false
    private language = 'ar'
    private options: EngineOptions | null = null
    private loadAbort: AbortController | null = null
    /** Invalidates an older load if a caller changes language while it is pending. */
    private loadGeneration = 0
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

    get previewWords(): readonly Word[] {
        return this.transcript.words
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
        if (this.active) throw errorWithCode('conflict')
        const generation = ++this.loadGeneration
        if (this.loadAbort) this.loadAbort.abort()
        const signal = this.options.signal
        if (signal.aborted) {
            this.loadingModel = false
            throw errorWithCode('cancelled')
        }

        let resolved: ReturnType<ModelManagerLike['resolve']>
        try {
            resolved = this.manager.resolve(language)
        } catch (error) {
            if (generation === this.loadGeneration) this.loadingModel = false
            throw error
        }
        const cache = this.options.cache !== false
        const modelKey = `${resolved.id}@${(resolved.model as { version?: string }).version ?? ''}`
        if (this.worker && this.loadedModelKey === modelKey && this.loadedCache === cache) {
            this.language = resolved.language
            this.loadingModel = false
            return
        }
        this.loadAbort = new AbortController()
        const abort = this.loadAbort
        this.loadingModel = true
        const forwardAbort = () => abort.abort()
        signal.addEventListener('abort', forwardAbort, { once: true })
        try {
            const loaded = await this.manager.load(language, {
                cache,
                signal: abort.signal,
                onProgress: (done, total) => this.options?.onProgress(done, total),
            })
            if (generation !== this.loadGeneration || signal.aborted || abort.signal.aborted || this.disposed)
                throw errorWithCode('cancelled')
            await this.rebuildWorker(loaded)
            const builtWorker = this.worker
            if (
                generation !== this.loadGeneration ||
                signal.aborted ||
                abort.signal.aborted ||
                this.disposed
            ) {
                if (builtWorker && builtWorker === this.worker) this.disposeWorker(errorWithCode('cancelled'))
                throw errorWithCode('cancelled')
            }
            // Publish the language only after the matching assets and worker
            // have completed. A failed English download must never retarget a
            // still-usable Arabic worker.
            this.language = resolved.language
            this.loadedModelKey = modelKey
            this.loadedCache = cache
        } catch (error) {
            if (isAbortError(error) || signal.aborted || abort.signal.aborted)
                throw errorWithCode('cancelled')
            throw error
        } finally {
            signal.removeEventListener('abort', forwardAbort)
            if (this.loadAbort === abort) this.loadAbort = null
            if (generation === this.loadGeneration) this.loadingModel = false
        }
    }

    async start(numericForm = false): Promise<void> {
        if (this.loadingModel) throw errorWithCode('conflict')
        if (!this.worker || !this.loadedModelKey) throw errorWithCode('modelMissing')
        if (this.active) throw errorWithCode('alreadyStarted')
        this.transcript.reset()
        const language = this.language
        const arabicFieldHints = language === 'ar' ? this.options?.arabicFieldHints : undefined
        await this.request('start', { language, arabicFieldHints, numericForm }, [], START_TIMEOUT_MS)
        this.active = true
    }

    async acceptAudio(samples: Float32Array): Promise<void> {
        if (!this.active || !this.worker) throw errorWithCode('notStarted')
        if (!samples.length) return
        // Never transfer a caller-owned view. AudioWorklet callers commonly
        // reuse a buffer after this promise resolves.
        const copy = new Float32Array(samples)
        const response = await this.request(
            'audio',
            { samples: copy.buffer },
            [copy.buffer],
            AUDIO_TIMEOUT_MS,
        )
        this.applyEvents(response.events ?? [])
    }

    async stop(): Promise<{ text: string; originalText?: string }> {
        const { text, originalText } = await this.stopWithWords()
        return originalText === undefined ? { text } : { text, originalText }
    }

    async stopWithWords(): Promise<{ text: string; originalText?: string; words: readonly Word[] }> {
        if (!this.active || !this.worker) return { text: '', words: [] }
        const response = await this.request('stop', {}, [], STOP_TIMEOUT_MS)
        this.applyEvents(response.events ?? [])
        this.active = false
        const text = this.transcript.finalText
        const originalText = this.transcript.originalText
        const words = this.transcript.committedWords
        this.transcript.reset()
        this.options = null
        return { text, originalText, words }
    }

    async detect(samples: Float32Array) {
        const copy = samples.slice().buffer
        return (await this.request('detect', { samples: copy }, [copy], AUDIO_TIMEOUT_MS)).language
    }

    async decodeSection(samples: Float32Array) {
        const copy = samples.slice().buffer
        return (await this.request('section', { samples: copy, language: this.language }, [copy], STOP_TIMEOUT_MS)).text ?? ''
    }

    async cancel(): Promise<void> {
        if (!this.worker) {
            this.active = false
            this.transcript.reset()
            return
        }
        if (this.active) {
            const worker = this.worker
            const generation = this.workerGeneration
            try {
                await this.request('cancel', {}, [], CANCEL_TIMEOUT_MS)
            } catch (error) {
                this.failWorker(
                    error instanceof Error ? error : errorWithCode('workerFailed'),
                    worker,
                    generation,
                )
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
        this.loadGeneration++
        this.loadingModel = false
        this.loadAbort?.abort()
        this.loadAbort = null
        this.disposeWorker(errorWithCode('disposed'))
        this.transcript.reset()
    }

    private applyEvents(events: readonly RecognitionEvent[]): void {
        if (!events.length) return
        const previous = this.transcript.text
        const text = this.transcript.applyAll(events)
        if (text !== previous) this.options?.onPartial(text)
    }

    private async rebuildWorker(assets: AssetBuffers): Promise<void> {
        this.disposeWorker()
        if (typeof Worker === 'undefined') throw errorWithCode('browserUnsupported')
        if (typeof URL === 'undefined' || typeof Blob === 'undefined' || !URL.createObjectURL) {
            throw errorWithCode('browserUnsupported')
        }
        const workerBlob = new Blob([assets.worker], { type: 'text/javascript' })
        this.workerUrl = URL.createObjectURL(workerBlob)
        let worker: WorkerLike
        try {
            worker = new Worker(this.workerUrl, { type: 'module' }) as unknown as WorkerLike
        } catch (error) {
            this.disposeWorker()
            throw error
        }
        const generation = this.workerGeneration
        this.worker = worker
        worker.onmessage = (event) => this.handleWorkerMessage(event.data, worker, generation)
        worker.onerror = (event) =>
            this.failWorker(errorWithCode('workerFailed', event.message), worker, generation)
        worker.onmessageerror = () =>
            this.failWorker(errorWithCode('workerMessageFailed'), worker, generation)
        try {
            await this.request(
                'init',
                {
                    wasm: assets.wasm,
                    model: assets.model,
                    vad: assets.vad,
                    lid: assets.lid,
                },
                [assets.wasm, assets.model, assets.vad, ...(assets.lid ? [assets.lid] : [])],
                INIT_TIMEOUT_MS,
            )
            if (worker !== this.worker || generation !== this.workerGeneration)
                throw errorWithCode('cancelled')
            this._workletUrl = URL.createObjectURL(new Blob([assets.worklet], { type: 'text/javascript' }))
        } catch (error) {
            if (worker === this.worker) this.disposeWorker()
            throw error
        }
    }

    private disposeWorker(reason = errorWithCode('replaced')): void {
        this.workerGeneration++
        this.rejectPending(reason)
        const worker = this.worker
        if (worker) {
            worker.onmessage = null
            worker.onerror = null
            worker.onmessageerror = null
            worker.terminate()
        }
        if (this.workerUrl && typeof URL !== 'undefined') URL.revokeObjectURL(this.workerUrl)
        if (this._workletUrl && typeof URL !== 'undefined') URL.revokeObjectURL(this._workletUrl)
        this.worker = null
        this.workerUrl = null
        this._workletUrl = ''
        this.active = false
        this.loadedModelKey = null
        this.loadedCache = null
    }

    private request(
        type: string,
        data: Record<string, unknown> = {},
        transfer: Transferable[] = [],
        timeoutMs = 120_000,
    ): Promise<WorkerMessage> {
        const worker = this.worker
        if (!worker) return Promise.reject(errorWithCode('workerUnavailable'))
        const generation = this.workerGeneration
        const requestId = this.nextRequestId++
        return new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                const pending = this.pending.get(requestId)
                if (!pending || pending.worker !== worker || pending.generation !== generation) return
                this.failWorker(errorWithCode('workerTimeout'), worker, generation)
            }, timeoutMs)
            this.pending.set(requestId, { resolve, reject, timeout, worker, generation })
            try {
                worker.postMessage({ type, requestId, ...data }, transfer)
            } catch (error) {
                const workerError = error instanceof Error ? error : errorWithCode('workerMessageFailed')
                this.failWorker(workerError, worker, generation)
            }
        })
    }

    private handleWorkerMessage(message: WorkerMessage, worker: WorkerLike, generation: number): void {
        if (worker !== this.worker || generation !== this.workerGeneration) return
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

    private failWorker(error: Error, worker: WorkerLike, generation: number): void {
        if (worker !== this.worker || generation !== this.workerGeneration) return
        this.disposeWorker(error)
        this.transcript.reset()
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
