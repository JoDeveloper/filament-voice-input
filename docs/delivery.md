# Filament Voice Input · 0.1.1-alpha.2

**Private Arabic recognition preview.** See the [current measurements](recognition.md), [review controls](arabic.md) and [earlier performance study](performance.md). Keep manual review enabled for official records.

## Implementation status

| Status | Scope | Evidence and limits |
| --- | --- | --- |
| Implemented and verified | Local Composer install, discovery, public panel hook, macros, dedicated components, panel opt-in, permission closures and safety exclusions | Fresh path consumer, Testbench and [demo](../examples/demo/README.md). PHP 8.3 with Laravel 12 / Filament 4 / Livewire 3 and Laravel 12 / Filament 5 / Livewire 4, plus PHP 8.4 with Laravel 13 / Filament 5 / Livewire 4. |
| Implemented and verified | Pinned Arabic model, Silero, worker, real WASM, AudioWorklet, live preview, final decoding, pause, resume and cleanup | Real [CC0 clip](../tests/Fixtures/audio/NOTICE.md), browser microphone simulation, Web Audio and Node. Both upstream and independently rebuilt WASM recognized `الميس.` |
| Implemented and verified | Offline recognition, review and local processing in the tested browser | Same-origin GETs on first use, one model request, zero new requests during cached offline recognition, no capture POST, no third-party runtime request observed. Disconnected insertion stayed in review. Reconnection preserved the original value until a new explicit insertion. |
| Implemented and verified | Arabic and English translation keys, Arabic RTL and mobile-width dark mode, keyboard shortcut, Escape, preview, edits, cancel, guarded insertion, append, selection replacement and undo | [Browser tests](../tests/Browser), [adapter tests](../tests/JavaScript) and screenshots below. The recording track reached the ended state after stop. |
| Implemented and verified | Filament 5 text inputs, textareas, create/edit resource forms, relation manager, table action, custom page, sections, repeater, nested repeater, reorder, wizard, builder, tabs, modal, slide-over, dynamic controls, table and global search | Real recognition and insertion on the demo. Search uses explicit JS attachment. Validation failure, Livewire rerender, removal during capture, navigation and repeated sessions are covered. The demo uses request-local SQLite fixtures. |
| Implemented and verified | Asset and model management, diagnostics, checksums, install from disk, explicit version selection, removal and recovery | PHP tests include controlled HTTP responses using real model bytes. The preparation script verifies pinned downloads. Browser tests cover missing and damaged caches, failed transfer and permission denial. Unit tests cover failed version change and low quota. |
| Implemented and verified | English and Arabic setup guides, source and notices, local source ZIP, reproducible frontend and independent Rust builds | [Rebuild](wasm.md), [notices](../THIRD_PARTY_NOTICES.md), [installation](installation.md) and [CI commands](../CONTRIBUTING.md). The independent binary differs from the prebuilt upstream bytes. |
| Implemented but not verified | Extension points with third-party engines or new model bundles, full range of device audio constraints, actual Nakhla integration | The [integration example](nakhla-integration.md) uses public APIs and an example permission. Release checks run locally. |
| Partially implemented | RichEditor, MarkdownEditor and custom editable surfaces | Tiptap 3 and CodeMirror 5 passed real-library tests. Host code must supply the public editor instance. Native Filament editor lifecycle and EasyMDE integration require host checks. The DOM adapter accepts plain, unformatted `contenteditable="plaintext-only"` only. |
| Partially implemented | Speech and device evaluation | Synthetic prompts and a private human recording sample are measured. Real workplace microphones, a representative accent survey, screen readers and physical mobile testing are pending. |
| Implemented and verified | Firefox smoke | Firefox 162.0.1 recognized the CC0 utterance and inserted it in the local demo. See [browser support](browser-support.md) for the isolated profile and audio source. |
| Blocked | Production distribution approval | Proprietary host, model and source-delivery obligations require organizational review. Obtain acceptance on real data, devices and security policy before rollout. |
| Not implemented | Filament 3 support, automatic discovery of private editor state, a Saudi-specific model, automatic model upgrades, full offline Laravel or a background submission queue | The package deliberately limits its runtime to reviewed, local speech recognition. There is no cloud fallback. |

## Source and installation

The workspace root is the standalone `jodeveloper/filament-voice-input` package. PHP lives under `src/`, the UI and inference boundary under `resources/`, generated runtime files in `dist/`, declarations in `types/`, Rust source in `third_party/tinyasr-source.tar.gz`, and build/test helpers under `scripts/`. The separate Laravel application is in `examples/demo/`. The private source ZIP and its SHA-256 checksum are produced under `release/` by [local CI](../CONTRIBUTING.md#local-verification). The archive omits dependencies, local credentials, caches and both trained model files.

1. Use the [English](../README.md) or [Arabic](../README.ar.md) path repository procedure. The [demo](../examples/demo/README.md) already points at the root package.
2. Publish the runtime and install the model with `php artisan voice-input:install`, or supply the two staged gzip files using `--model-path`. Run `php artisan voice-input:verify` and `php artisan voice-input:doctor`.
3. Add `VoiceInputPlugin::make()->language('ar')->offline()->reviewBeforeInsert()` to the panel. Add `->voiceInput()` to eligible fields. See [all field methods](filament.md), [settings, events and JS APIs](customization.md), [Nakhla](nakhla-integration.md) and [editor registration](editors.md).
4. Open the diagnostics component, verify the cache and try a short recording. Keep the page open to test disconnected recognition. Submission and authorization remain with the host. See [privacy](../PRIVACY.md), [offline behavior](offline.md) and [deployment](enterprise-deployment.md).

## Architecture and upstream pin

The panel renders a same-origin stylesheet, deferred script and JSON configuration. A single tab controller owns a versioned, hash-checked model manager and one recording session. Browser capture is converted to 16 kHz mono Float32 in 640-sample chunks. A dedicated single-threaded SIMD worker runs TinyASR, reconciles streaming and final hypotheses, and passes the result to the local Arabic processor and review dialog. The adapter checks field identity and contents before mutation. No package callback submits a business action. See [architecture](architecture.md).

The [TinyASR web source](https://github.com/dkaraush/tinyasr/tree/39021c5372df3d311c9968583c60331e03ab097b/web) and the package [registry](../resources/models.json) use revision `39021c5372df3d311c9968583c60331e03ab097b`. The selected GitHub gzip is `ar.tzf.gz` (31,288,207 bytes) with embedded vocabulary. Streaming uses `silero_vad.onnx.gz` (1,936,861 bytes). Portable WASM is 885,977 bytes. A fresh install selects the 875,145-byte relaxed SIMD variant when supported. The [Hugging Face mirror](https://huggingface.co/TelegramMessenger/TinyASR/tree/7a22af6ecb5b28aab96afb92be6b528b079a4d7d/models) uses a different compressed stream with matching decompressed Arabic data. Deploy the exact bytes and digests listed in [licensing](licensing.md).

## Test evidence

| Local check | Result |
| --- | --- |
| Pest / Testbench | 49 tests, 249 assertions on each of [three combinations](compatibility.md). PCOV recorded calls to all 98 PHP methods and 658 of 766 statements. |
| Demo PHPUnit | 3 tests, 13 assertions |
| Vitest | 288 tests across 19 suites. V8 recorded 494/494 functions, 95.21% of lines and 80.14% of branches. |
| Playwright Chromium | 28 scenarios including real TinyASR audio, review controls and a simulated worker conflict. |
| Chromium stress | 100 consecutive captures with one reused worker, 100 ended tracks and zero external requests. The independent 180-second recording stopped at its limit and released its track. The local microphone fixture loops one public utterance. |
| Additional browser checks | WebKit 27.2, Firefox 162 demo and Chromium 161 isolated CSP smoke passed. [Full matrix](browser-support.md) |
| Static and build checks | Composer strict validation, Pint, PHPStan, strict TypeScript, declarations, ESLint, actionlint, two identical frontend builds and asset verification passed |
| Dependency advisories | Composer audit for both locks and npm audit reported no known vulnerabilities at the time of the local checks. Rerun before release. |
| Arabic recognition | [Paired measurements](recognition.md) cover synthetic standard and Gulf prompts, numeric values and an independent set of human recordings. |
| Terms and numbers | Keep review enabled. Recognition can miss names or digits, including entire values. |

## Actual interface

[Form](screenshots/form.png) · [Recording](screenshots/recording.png) · [Review](screenshots/review.png) · [Dark mobile viewport](screenshots/mobile-dark.png) · [Verified cache](screenshots/diagnostics.png)

![Arabic review screen](screenshots/review.png)

## GitHub and Packagist release procedure

- [x] Prepare the standalone PSR-4 library, auto-discovery metadata, checked-in builds, bilingual docs, changelog, security, privacy and notices.
- [x] Verify the source ZIP locally with a separate Composer path application, upgrade, rollback, model removal, recovery and demo tests.
- Review the [license and notices](licensing.md) and include the corresponding source. Obtain a separate legal review for proprietary deployments.
- Before production deployment, validate representative Gulf speech, mobile hardware, Firefox, assistive technology, panel CSP, real permission prompts and long recordings in staging. Agree thresholds for names and numbers with Nakhla stakeholders.
- Confirm repository ownership, package name availability, issue and private security reporting channels. Review included files for secrets and unwanted assets. Re-run dependency audits.
- Push the reviewed source, inspect CI results and tag the approved revision. Publish notes, ZIP, checksums, licenses and corresponding source.
- Submit the public repository to Packagist, configure secure update hooks and maintainer controls, verify Composer metadata and install the tag in a clean supported host. Test upgrade, rollback and removal.

## خلاصة التحقق

نجحت تجربة التعرف على تسجيل عربي حقيقي في المتصفح، وكذلك الإملاء بعد فصل الشبكة والصفحة مفتوحة. اجتازت الحزمة اختبارات PHP مع ثلاثة تركيبات من Laravel وFilament. لم تُختبر الدقة مع متحدثين سعوديين أو خليجيين في بيئة العمل، ولم تنجح المطابقة الدقيقة في المثالين العدديين بالصوت الاصطناعي. يلزم إبقاء المراجعة البشرية قبل اعتماد السجلات، وإكمال اختبار الأجهزة والمراجعة القانونية قبل الاستخدام في بيئة الإنتاج.
