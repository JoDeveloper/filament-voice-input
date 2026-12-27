export interface Word {
    text: string
    join?: boolean
}
export type RecognitionEvent =
    | { type: 'eou'; at: number; p: number }
    | { type: 'commit' | 'replace'; words: Word[] }
    | { type: 'partial'; open: Word[]; tail: Word[] }

interface Exports {
    memory: WebAssembly.Memory
    tinyasr_alloc(bytes: number): number
    tinyasr_dealloc(ptr: number, bytes: number): void
    tinyasr_load(
        model: number,
        size: number,
        vad: number,
        vadSize: number,
        error: number,
        capacity: number,
    ): number
    tinyasr_clock(): number
    tinyasr_session_new(
        model: number,
        lang: number,
        clock: number,
        beam: number,
        flags: number,
        err: number,
        n: number,
    ): number
    tinyasr_session_push(session: number, samples: number, count: number): number
    tinyasr_session_finish(session: number): number
    tinyasr_session_free(session: number): void
    tinyasr_free(model: number): void
}

/** Synchronous C ABI bridge. Run only in a dedicated worker or the offline benchmark. */
export class TinyAsrRuntime {
    private readonly api: Exports
    private model = 0
    private session = 0

    constructor(wasm: Uint8Array<ArrayBuffer>, model: Uint8Array, vad: Uint8Array) {
        const module = new WebAssembly.Module(wasm)
        this.api = new WebAssembly.Instance(module, {
            env: { now: () => performance.now() / 1000 },
        }).exports as unknown as Exports
        this.model = this.withBytes(model, (m) =>
            this.withBytes(vad, (v) =>
                this.withBytes(new Uint8Array(512), (e) =>
                    this.api.tinyasr_load(m, model.length, v, vad.length, e, 512),
                ),
            ),
        )
        if (!this.model) throw new Error('corrupted')
    }

    // Memory can grow across any allocation. Never retain views across calls.
    private withBytes<T>(bytes: Uint8Array, use: (ptr: number) => T): T {
        const p = this.api.tinyasr_alloc(bytes.length)
        if (!p) throw new Error('memory')
        try {
            new Uint8Array(this.api.memory.buffer, p, bytes.length).set(bytes)
            return use(p)
        } finally {
            this.api.tinyasr_dealloc(p, bytes.length)
        }
    }

    get memoryBytes() {
        return this.api.memory.buffer.byteLength
    }

    start(language: string) {
        if (!this.model || this.session || !/^[a-zA-Z0-9_-]+$/.test(language)) throw new Error('conflict')
        this.session = this.withBytes(new TextEncoder().encode(language + '\0'), (l) =>
            this.withBytes(new Uint8Array(512), (e) =>
                this.api.tinyasr_session_new(this.model, l, this.api.tinyasr_clock(), 1, 0, e, 512),
            ),
        )
        if (!this.session) throw new Error('language')
    }

    private events(ptr: number): RecognitionEvent[] {
        const view = new Uint8Array(this.api.memory.buffer)
        const end = view.indexOf(0, ptr)
        if (!ptr || end < ptr) throw new Error('processingFailed')
        return JSON.parse(new TextDecoder().decode(view.subarray(ptr, end)))
    }

    push(samples: Float32Array) {
        if (!this.session) throw new Error('conflict')
        const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength)
        return this.withBytes(bytes, (p) => {
            try {
                return this.events(this.api.tinyasr_session_push(this.session, p, samples.length))
            } finally {
                new Uint8Array(this.api.memory.buffer, p, bytes.length).fill(0)
            }
        })
    }

    finish() {
        if (!this.session) throw new Error('conflict')
        try {
            return this.events(this.api.tinyasr_session_finish(this.session))
        } finally {
            this.cancel()
        }
    }

    cancel() {
        if (this.session) this.api.tinyasr_session_free(this.session)
        this.session = 0
    }

    dispose() {
        this.cancel()
        if (this.model) this.api.tinyasr_free(this.model)
        this.model = 0
    }
}
