# Architecture decisions

The reference host uses Filament 5 with its native theme. The demo is a separate Composer path consumer. Laravel discovers the provider and Filament supplies Alpine, Livewire, theme styles and icons.

## Engine boundary

[Upstream source and web example](https://github.com/dkaraush/tinyasr/tree/39021c5372df3d311c9968583c60331e03ab097b/web) define the ABI. Use the single-threaded SIMD128 binary in a dedicated worker, without shared memory, cross-origin isolation, optional language identification or TinyPar. The core C API accepts normalized mono 16 kHz float audio, arbitrary chunks (the browser targets 640 samples, 40 ms). The model includes vocabulary. Streaming sessions require the Silero VAD file. Resolve the [language](languages.md) before microphone access. Reuse a verified worker for Arabic locale variants that use the same model. A different bundle must finish loading before a session can start. Arabic decoding uses beam search. English gets 400 ms of silent context to protect short initial words, with event times corrected to the microphone timeline. The UI renders provisional hypotheses separately and never posts audio or partial text.

The pinned GitHub ar.tzf.gz has 31,288,207 bytes. The [model repository](https://huggingface.co/TelegramMessenger/TinyASR/tree/7a22af6ecb5b28aab96afb92be6b528b079a4d7d/models) has 31,288,180. Both decompress to SHA-256 9d7104277ee5cb5e6e2b66ad135ea1eea841ea43b1eb4108227e1ad47bcfaf41. Install the exact GitHub gzip stream. Never substitute hashes or select a moving branch.

## Deployment

Bundle the small executable assets. Ship no trained model in Composer. Pin sizes, hashes and download sources for the administrator. Pass only same-origin URLs to browsers. Verify before instantiation, retain previous cache versions and permit recognition on an already open page. Offline application navigation and submission stay with the host.

## End-to-end lifecycle

1. Laravel package discovery loads macros, translation namespaces, diagnostics Blade components and Artisan commands. The panel adds deferred assets using the public head render hook. Each configured wrapper receives serialized settings after field authorization and safety checks.
2. One browser controller mounts adjacent buttons, observes Livewire DOM changes, and captures the target identity, selection and original value. It rejects concurrent recording. Field removal, backgrounding, cancellation and Livewire navigation interrupt capture. Inline review refuses stale writes. Reorder and wizard transitions are tested.
3. The model manager resolves the requested locale, shares in-flight requests, bounds downloads and verifies hashes. Only worker, worklet, WASM, VAD and model bytes enter the voice cache. Worker and worklet blob URLs originate from verified buffers and are revoked on disposal.
4. The browser requests an audio stream on use. The AudioWorklet mixes mono, applies the resampling filter and produces Float32 blocks at 16 kHz. An amplitude detector powers the waveform and optional silence timeout. The recognition queue is capped at 32 blocks. Backpressure interrupts the session instead of retaining unbounded audio. The worker decompresses model assets and calls the WASM C exports.
5. TinyASR produces partial, commit, replace and end-of-utterance events. The transcript manager reconciles provisional words and committed text. On stop the capture path drains pending buffers before the worker finishes the session. In bilingual mode, both workers use the current recording held in a temporary in-memory buffer for the final pass. The buffer is cleared after recognition. Arabic sessions can also keep a short rolling audio window for local identifier checks. Ordinary text inserts inline after Stop, while numeric and explicitly reviewed drafts stay outside Livewire until insertion.
6. A DOM adapter writes plain text through the host's normal input and change events. Editor adapters call public document commands. Undo checks for further changes first. Idle disposal and privacy mode release worker resources. Host permissions and validation still apply.

The [Filament plugin documentation](https://filamentphp.com/docs/5.x/plugins/panel-plugins) describes the public plugin lifecycle. See [field bindings](filament.md), [extension contracts](customization.md), [cache behavior](offline.md), and [runtime build](wasm.md).
