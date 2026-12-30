export interface Word {
    text: string
    join?: boolean
    start?: number
    end?: number
    originalText?: string
}
export type RecognitionEvent =
    | { type: 'eou'; at: number; p: number }
    | { type: 'commit' | 'replace'; words: Word[] }
    | { type: 'partial'; open: Word[]; tail: Word[] }

const RATE = 16_000
const ENGLISH_LEAD_IN = 0.4

/** Keep only recent PCM. Times on committed words are absolute, in seconds. */
export class IdentifierWindow {
    private readonly ring = new Float32Array(12 * RATE)
    private total = 0
    private remaining = 2

    append(samples: Float32Array) {
        const ring = this.ring
        this.total += samples.length
        const tail = samples.subarray(Math.max(0, samples.length - ring.length))
        const at = (this.total - tail.length) % ring.length
        const n = Math.min(tail.length, ring.length - at)
        ring.set(tail.subarray(0, n), at)
        if (n < tail.length) ring.set(tail.subarray(n))
    }

    reset() {
        this.ring.fill(0)
        this.total = 0
        this.remaining = 2
    }

    inspect(words: Word[], decode: (audio: Float32Array) => string) {
        for (let i = 1; i < words.length && this.remaining; i++) {
            // A second pass is justified only for an explicitly labelled ID.
            const label = words[i - 1].text
            if (!/^(?:و?رقم|بالرقم|الرقم)$/u.test(label)) continue
            let index = i
            if (
                /^(?:الطلب|المعاملة|المرجع|الشحنة|التذكرة|الملف|العقد|الفاتورة|البلاغ|الهوية|الحساب|الحوالة|الجوال|الهاتف|الموبايل|التلفون|التليفون)$/u.test(
                    words[index].text,
                )
            )
                index++
            if (words[index]?.text === 'هو') index++
            const next = words[index + 1]
            if (next && !/^(?:في|من|على|إلى|الى|لدى|عند|بعد|قبل|ثم)$/u.test(next.text)) continue
            if (index < words.length) this.inspectWord(words[index], words[index - 1], next, decode)
        }
    }

    private inspectWord(
        word: Word,
        prefix: Word,
        next: Word | undefined,
        decode: (audio: Float32Array) => string,
    ) {
        const match = /^([0-9]{3,12}|[٠-٩]{3,12}|[۰-۹]{3,12})([.،؟!]?)$/u.exec(word.text)
        if (
            !match ||
            word.join ||
            word.start === undefined ||
            word.end === undefined ||
            prefix.end === undefined
        )
            return
        const { start, end } = word
        const digits = match[1]
        if (!(
            start >= prefix.end &&
            prefix.end >= 0 &&
            end <= this.total / RATE + 0.05 &&
            end - start >= digits.length * 0.35 &&
            end - start <= 8
        ))
            return

        const first = Math.round(Math.max(prefix.end, start - 0.16) * RATE)
        // Word boundaries are approximate. Split a gap at its midpoint to
        // avoid feeding the next word to the isolated recognizer.
        if (next && !(next.start !== undefined && next.start >= end)) return
        const until = next?.start === undefined ? end + 0.9 : Math.min(end + 0.9, (end + next.start) / 2)
        const last = Math.min(this.total, Math.round(until * RATE))
        if (first < this.total - this.ring.length) return
        this.remaining--
        const pad = Math.round(RATE * 0.2)
        const audio = new Float32Array(last - first + pad + Math.round(RATE * 0.3))
        const at = first % this.ring.length
        const n = Math.min(last - first, this.ring.length - at)
        audio.set(this.ring.subarray(at, at + n), pad)
        if (n < last - first) audio.set(this.ring.subarray(0, last - first - n), pad + n)
        try {
            const heard = decode(audio).replace(/[.،؟!]$/u, '')
            // Accept a digit string or individual digits. Never concatenate
            // groups such as two distinct two-digit numbers.
            if (!/^(?:[0-9٠-٩۰-۹]+|[0-9٠-٩۰-۹](?:،? [0-9٠-٩۰-۹])+)$/u.test(heard)) return
            const alternative = heard.replace(/[، ]/gu, '')
            if (alternative.length !== digits.length + 1) return
            // Reject a second reading that switches numeral systems, even
            // when just the additional digit uses a different script.
            if (!/^(?:[0-9]+|[٠-٩]+|[۰-۹]+)$/u.test(alternative)) return
            // Only a single internal omission qualifies. Keep both readings
            // for explicit comparison in review, even with auto-insert on.
            for (let i = 1; i < digits.length; i++) {
                if (alternative.slice(0, i) + alternative.slice(i + 1) !== digits) continue
                word.originalText = word.text
                word.text = alternative + match[2]
                return
            }
        } finally {
            audio.fill(0)
        }
    }
}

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
    tinylid_load(ptr: number, length: number): number
    tinylid_num_languages(model: number): number
    tinylid_language(model: number, index: number): number
    tinylid_predict(model: number, audio: number, count: number, rate: number, exact: number, output: number): number
    tinylid_free(model: number): void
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
    tinyasr_file_new(model: number, lang: number, beam: number, err: number, n: number): number
    tinyasr_file_push(file: number, ptr: number, count: number): void
    tinyasr_file_finish(file: number): void
    tinyasr_file_next(file: number): number
    tinyasr_file_free(file: number): void
    tinyasr_session_push(session: number, samples: number, count: number): number
    tinyasr_session_finish(session: number): number
    tinyasr_session_set_context(
        session: number,
        title: number,
        description: number,
        caption: number,
        score: number,
    ): void
    tinyasr_session_free(session: number): void
    tinyasr_free(model: number): void
}

// Arabic often joins "and" to the next field name. Hint both forms so the
// decoder can hear the boundary between amounts even without a currency.
export function arabicFieldContext(hints?: readonly string[]): string {
    if (!Array.isArray(hints)) return ''
    const words = new Set<string>()
    for (const hint of hints) {
        if (typeof hint !== 'string') continue
        for (const word of hint.split(/\s+/u)) {
            if (word.length > 48 || !/^\p{Script=Arabic}+$/u.test(word) || /\p{N}/u.test(word)) continue
            words.add(word)
            words.add('و' + word)
            if (words.size >= 32) return [...words].join(' ')
        }
    }
    return [...words].join(' ')
}

/** Synchronous C ABI bridge. Run only in a dedicated worker or the offline benchmark. */
export class TinyAsrRuntime {
    private readonly api: Exports
    private model = 0
    private detector = 0
    private readonly languages: string[] = []
    private session = 0
    private recent?: IdentifierWindow
    private language = ''
    private readonly encoder = new TextEncoder()
    private readonly decoder = new TextDecoder()

    constructor(wasm: Uint8Array<ArrayBuffer>, model: Uint8Array, vad: Uint8Array, lid?: Uint8Array) {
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
        if (lid) {
            this.detector = this.withBytes(lid, p => this.api.tinylid_load(p, lid.length))
            if (!this.detector) throw new Error('corrupted')
            const count = this.api.tinylid_num_languages(this.detector)
            for (let i = 0; i < count; i++) {
                const ptr = this.api.tinylid_language(this.detector, i)
                const view = new Uint8Array(this.api.memory.buffer)
                this.languages.push(this.decoder.decode(view.subarray(ptr, view.indexOf(0, ptr))))
            }
            if (!this.languages.includes('ar') || !this.languages.includes('en')) throw new Error('corrupted')
        }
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

    start(language: string, arabicFieldHints?: readonly string[], numericForm = false) {
        if (!this.model || this.session || !/^[a-zA-Z0-9_-]+$/.test(language)) throw new Error('conflict')
        const arabic = language === 'ar' || language.startsWith('ar-')
        const context = arabic ? arabicFieldContext(arabicFieldHints) : ''
        // Greedy English decoding can drop an entire “price twelve” between
        // name and quantity at finalization. Keep a second hypothesis for
        // numeric forms so we never need to commit an unverified preview.
        const beam = context ? 4 : language === 'en' && numericForm ? 2 : 1
        this.session = this.withBytes(this.encoder.encode(language + '\0'), (l) =>
            this.withBytes(new Uint8Array(512), (e) =>
                this.api.tinyasr_session_new(this.model, l, this.api.tinyasr_clock(), beam, 0, e, 512),
            ),
        )
        if (!this.session) throw new Error('language')
        this.language = language
        try {
            if (context) {
                this.withBytes(this.encoder.encode(context + '\0'), (ptr) =>
                    this.api.tinyasr_session_set_context(this.session, ptr, 0, 0, 2),
                )
            }
            if (arabic) this.recent ??= new IdentifierWindow()
            if (language === 'en') {
                // Very short words can be lost when speech begins in the first
                // frames. Give the English decoder silence as left context.
                this.push(new Float32Array(RATE * ENGLISH_LEAD_IN))
            }
        } catch (error) {
            this.cancel()
            throw error
        }
    }

    private read<T>(ptr: number): T {
        const view = new Uint8Array(this.api.memory.buffer)
        const end = view.indexOf(0, ptr)
        if (!ptr || end < ptr) throw new Error('processingFailed')
        return JSON.parse(this.decoder.decode(view.subarray(ptr, end)))
    }

    private withAudio<T>(samples: Float32Array, use: (ptr: number) => T): T {
        const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength)
        return this.withBytes(bytes, (p) => {
            try {
                return use(p)
            } finally {
                new Uint8Array(this.api.memory.buffer, p, bytes.length).fill(0)
            }
        })
    }

    /** Compare only the two installed languages. Short names often have low absolute scores. */
    detect(samples: Float32Array): 'ar' | 'en' | undefined {
        if (!this.detector || samples.length < RATE * 0.25) return
        const api = this.api
        return this.withBytes(new Uint8Array(this.languages.length * 4), output =>
            this.withAudio(samples, audio => {
                if (api.tinylid_predict(this.detector, audio, samples.length, RATE, 0, output) !== 0) return
                const scores = new Float32Array(api.memory.buffer, output, this.languages.length)
                const ar = scores[this.languages.indexOf('ar')]
                const en = scores[this.languages.indexOf('en')]
                if (Math.max(ar, en) < 0.02) return
                if (en > ar * 4) return 'en'
                if (ar > en * 4) return 'ar'
            }),
        )
    }

    decodeSection(samples: Float32Array, language: string): string {
        // The worker serializes requests. As with identifier checks, a file
        // decoder owns its own state and never pushes into the live session.
        if (!['ar', 'en'].includes(language) || (this.session && this.language !== language)) throw new Error('conflict')
        const padded = new Float32Array(samples.length + RATE * 0.7)
        try {
            padded.set(samples, RATE * ENGLISH_LEAD_IN)
            let text = this.decodeShortPhrase(padded, language)
            let retries = 0
            // A coarse word boundary can include the onset of the next label,
            // causing the file decoder to return two utterances. Retry just inside it.
            if (!text && samples.length > RATE * 0.6) {
                const edge = RATE * 0.08
                // A pause before the name can be longer than the speech itself.
                // Retain 60 ms of context before the first audible frame.
                const block = RATE * 0.02
                let onset = 0
                while (onset + block <= Math.min(samples.length / 2, RATE * 0.5)) {
                    let energy = 0
                    for (let i = onset; i < onset + block; i++) energy += samples[i] ** 2
                    if (energy / block >= 0.005 ** 2) break
                    onset += block
                }
                const starts = [Math.max(edge, onset - 3 * block)]
                // A faint leading sound can mask a short value. Only retry if the
                // first two passes found no words and a distinct pause was present.
                if (onset > edge) starts.push(onset + block)
                for (const start of starts) {
                    retries++
                    padded.fill(0)
                    padded.set(samples.subarray(start, samples.length - edge), RATE * ENGLISH_LEAD_IN)
                    text = this.decodeShortPhrase(padded, language)
                    if (text) break
                }
            }
            // Brief names can end before the speech detector opens. One
            // slower read gives it more frames without changing the live stream.
            if (
                !text && retries < 2 && language === 'en' &&
                samples.length >= RATE * 0.25 && samples.length <= RATE * 0.9
            ) {
                padded.fill(0)
                for (let i = 0; i < samples.length * 1.1; i++) {
                    const position = i / 1.1
                    const left = Math.floor(position)
                    const right = Math.min(left + 1, samples.length - 1)
                    padded[RATE * ENGLISH_LEAD_IN + i] =
                        samples[left] + (samples[right] - samples[left]) * (position - left)
                }
                text = this.decodeShortPhrase(padded, language)
            }
            return text.replace(/[.…،,!?؟]+$/u, '').trim()
        } finally {
            padded.fill(0)
        }
    }

    private decodeShortPhrase(samples: Float32Array, language: string): string {
        const api = this.api
        const file = this.withBytes(this.encoder.encode(language + '\0'), (p) =>
            api.tinyasr_file_new(this.model, p, 4, 0, 0),
        )
        if (!file) return ''
        try {
            this.withAudio(samples, (p) => api.tinyasr_file_push(file, p, samples.length))
            api.tinyasr_file_finish(file)
            const ptr = api.tinyasr_file_next(file)
            if (!ptr) return ''
            const words = this.read<Word[]>(ptr)
            return words.length <= 13 && !api.tinyasr_file_next(file)
                ? words.map((w) => w.text).join(' ')
                : ''
        } finally {
            api.tinyasr_file_free(file)
        }
    }

    private events(ptr: number): RecognitionEvent[] {
        const events = this.read<RecognitionEvent[]>(ptr)
        for (const event of events) {
            if (this.language === 'en') {
                // Keep event timestamps relative to the microphone stream.
                if (event.type === 'eou') event.at = Math.max(0, event.at - ENGLISH_LEAD_IN)
                else {
                    const words = event.type === 'partial' ? [...event.open, ...event.tail] : event.words
                    for (const word of words) {
                        if (word.start !== undefined) word.start = Math.max(0, word.start - ENGLISH_LEAD_IN)
                        if (word.end !== undefined) word.end = Math.max(0, word.end - ENGLISH_LEAD_IN)
                    }
                }
            } else if (event.type === 'commit')
                this.recent?.inspect(event.words, (audio) => this.decodeShortPhrase(audio, this.language))
        }
        return events
    }

    push(samples: Float32Array) {
        if (!this.session) throw new Error('conflict')
        this.recent?.append(samples)
        return this.withAudio(samples, (p) =>
            this.events(this.api.tinyasr_session_push(this.session, p, samples.length)),
        )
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
        this.recent?.reset()
        this.recent = undefined
        this.language = ''
        if (this.session) this.api.tinyasr_session_free(this.session)
        this.session = 0
    }

    dispose() {
        this.cancel()
        if (this.detector) this.api.tinylid_free(this.detector)
        this.detector = 0
        if (this.model) this.api.tinyasr_free(this.model)
        this.model = 0
    }
}
