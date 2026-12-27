# Filament Voice Input · 0.1.0-rc.1

**Release candidate for evaluation.** A real human Arabic sample decoded through TinyASR in the browser, including with the page disconnected. Numeric exact match failed in both synthetic numeric cases. Review the transcript before using it for official records.

## Implementation status

| Status | Scope | Evidence and limits |
| --- | --- | --- |
| Implemented and verified | Local Composer install, discovery, public panel hook, macros, dedicated components, panel opt-in, permission closures and safety exclusions | Fresh path consumer, Testbench and [demo](../examples/demo/README.md). PHP 8.4.29 with Laravel 12 / Filament 4 / Livewire 3, Laravel 12 / Filament 5 / Livewire 4 and Laravel 13 / Filament 5 / Livewire 4. |
| Implemented and verified | Pinned Arabic model, Silero, worker, real WASM, AudioWorklet, live preview, final decoding, pause, resume and cleanup | Real [CC0 clip](../tests/Fixtures/audio/NOTICE.md), browser microphone simulation, Web Audio and Node. Both upstream and independently rebuilt WASM recognized `الميس.` |
| Implemented and verified | Offline recognition, review and local processing in the tested browser | Same-origin GETs on first use, one model request, zero new requests during cached offline recognition, no capture POST, no third-party runtime request observed. Disconnected insertion stayed in review. Reconnection preserved the original value until a new explicit insertion. |
| Implemented and verified | Arabic and English translation keys, Arabic RTL and mobile-width dark mode, keyboard shortcut, Escape, preview, edits, cancel, guarded insertion, append, selection replacement and undo | [Browser tests](../tests/Browser), [adapter tests](../tests/JavaScript) and screenshots below. The recording track reached the ended state after stop. |
| Implemented and verified | Filament 5 text inputs, textareas, create/edit resource forms, relation manager, table action, custom page, sections, repeater, nested repeater, reorder, wizard, builder, tabs, modal, slide-over, dynamic controls, table and global search | Real recognition and insertion on the demo. Search uses explicit JS attachment. Validation failure, Livewire rerender, removal during capture, navigation and repeated sessions are covered. The demo uses request-local SQLite fixtures. |
| Implemented and verified | Asset and model management, diagnostics, checksums, install from disk, explicit version selection, removal and recovery | PHP tests include controlled HTTP responses using real model bytes. The preparation script verifies pinned downloads. Browser tests cover missing and damaged caches, failed transfer and permission denial. Unit tests cover failed version change and low quota. |
| Implemented and verified | English and Arabic setup guides, source and notices, local source ZIP, reproducible frontend and independent Rust builds | [Rebuild](wasm.md), [notices](../THIRD_PARTY_NOTICES.md), [installation](installation.md) and [CI commands](../CONTRIBUTING.md). The independent binary differs from the prebuilt upstream bytes. |
| Implemented but not verified | Extension points with third-party engines or new model bundles, full range of device audio constraints, actual Nakhla integration | The [integration example](nakhla-integration.md) uses public APIs and an example permission. Review [CI results](https://github.com/JoDeveloper/filament-voice-input/actions) separately. |
| Partially implemented | RichEditor, MarkdownEditor and custom editable surfaces | Tiptap 3 and CodeMirror 5 passed real-library tests. Host code must supply the public editor instance. Native Filament editor lifecycle and EasyMDE integration require host checks. The DOM adapter accepts plain, unformatted `contenteditable="plaintext-only"` only. |
| Partially implemented | Accuracy, performance, device and accessibility evaluation | Twelve synthetic prompts in two conditions and one short human clip are measured. No human Saudi/Gulf benchmark, diverse microphones, long-session soak, screen-reader audit or physical mobile matrix. WebKit had a stream injection smoke test. Filament 4 has PHP coverage only. |
| Blocked | Firefox browser validation | Playwright failed during launch with “Could not find profile folder”. Use a separate Firefox runner with a working profile as described in [browser support](browser-support.md). |
| Blocked | Production distribution approval | Proprietary host, model and source-delivery obligations require organizational review. Obtain acceptance on real data, devices and security policy before rollout. |
| Not implemented | Filament 3 support, automatic discovery of private editor state, a Saudi-specific model, automatic model upgrades, full offline Laravel or a background submission queue | The package deliberately limits its runtime to reviewed, local speech recognition. There is no cloud fallback. |

## Source and installation

The workspace root is the standalone `jodeveloper/filament-voice-input` package. PHP lives under `src/`, the UI and inference boundary under `resources/`, generated runtime files in `dist/`, declarations in `types/`, Rust source in `third_party/tinyasr-source.tar.gz`, and build/test helpers under `scripts/`. The separate Laravel application is in `examples/demo/`. See the [GitHub release](https://github.com/JoDeveloper/filament-voice-input/releases/tag/v0.1.0-rc.1) for the source ZIP and SHA-256 checksum. The archive omits dependencies, local credentials, caches and both trained model files.

1. Use the [English](../README.md) or [Arabic](../README.ar.md) path repository procedure. The [demo](../examples/demo/README.md) already points at the root package.
2. Publish the runtime and install the model with `php artisan voice-input:install`, or supply the two staged gzip files using `--model-path`. Run `php artisan voice-input:verify` and `php artisan voice-input:doctor`.
3. Add `VoiceInputPlugin::make()->language('ar')->offline()->reviewBeforeInsert()` to the panel. Add `->voiceInput()` to eligible fields. See [all field methods](filament.md), [settings, events and JS APIs](customization.md), [Nakhla](nakhla-integration.md) and [editor registration](editors.md).
4. Open the diagnostics component, verify the cache and try a short recording. Keep the page open to test disconnected recognition. Submission and authorization remain with the host. See [privacy](../PRIVACY.md), [offline behavior](offline.md) and [deployment](enterprise-deployment.md).

## Architecture and upstream pin

The panel renders a same-origin stylesheet, deferred script and JSON configuration. A single tab controller owns a versioned, hash-checked model manager and one recording session. Browser capture is converted to 16 kHz mono Float32 in 640-sample chunks. A dedicated single-threaded SIMD worker runs TinyASR, reconciles streaming and final hypotheses, and passes the result to the local Arabic processor and review dialog. The adapter checks field identity and contents before mutation. No package callback submits a business action. See [architecture](architecture.md).

The [TinyASR web source](https://github.com/dkaraush/tinyasr/tree/39021c5372df3d311c9968583c60331e03ab097b/web) and the package [registry](../resources/models.json) use revision `39021c5372df3d311c9968583c60331e03ab097b`. The selected GitHub gzip is `ar.tzf.gz` (31,288,207 bytes) with embedded vocabulary. Streaming uses `silero_vad.onnx.gz` (1,936,861 bytes). The supplied WASM is 885,977 bytes. The [Hugging Face mirror](https://huggingface.co/TelegramMessenger/TinyASR/tree/7a22af6ecb5b28aab96afb92be6b528b079a4d7d/models) uses a different compressed stream with matching decompressed Arabic data. Deploy the exact bytes and digests listed in [licensing](licensing.md).

## Test evidence

| Local check | Result |
| --- | --- |
| Pest / Testbench | 23 tests, 79 assertions on each of [three combinations](compatibility.md) |
| Demo PHPUnit | 3 tests, 13 assertions |
| Vitest | 49 tests across 7 suites |
| Playwright Chromium | 13 scenarios with actual model and file-backed microphone where recording applies |
| Additional browser checks | WebKit 27.2 demo and Chromium 161 isolated CSP smoke passed. [Full matrix](browser-support.md) |
| Static and build checks | Composer strict validation, Pint, PHPStan, strict TypeScript, declarations, ESLint, actionlint, two identical frontend builds and asset verification passed |
| Dependency advisories | Composer audit for both locks and npm audit reported no known vulnerabilities at the time of the local checks. Rerun before release. |
| Synthetic clean / 15 dB noise | WER 12.64% / 17.24%, CER 6.31% / 7.66%, mean inference 3031 / 3067 ms, mean real-time factor 0.54 / 0.55 |
| Terms and numbers | Exact numeric forms 0/2 in both conditions. Selected names 1/2 clean and 0/2 with noise. Use human review. [Measurements and hardware](benchmarks.md) |

## Actual interface

[Form](screenshots/form.png) · [Recording](screenshots/recording.png) · [Review](screenshots/review.png) · [Dark mobile viewport](screenshots/mobile-dark.png) · [Verified cache](screenshots/diagnostics.png)

![Arabic review screen](screenshots/review.png)

## GitHub and Packagist release procedure

- [x] Prepare the standalone PSR-4 library, auto-discovery metadata, checked-in builds, bilingual docs, changelog, security, privacy and notices.
- [x] Verify the source ZIP locally with a separate Composer path application, model integrity and demo tests.
- Review the [license and notices](licensing.md) and include the corresponding source. Obtain a separate legal review for proprietary deployments.
- Before production deployment, validate representative Gulf speech, mobile hardware, Firefox, assistive technology, panel CSP, real permission prompts and long recordings in staging. Agree thresholds for names and numbers with Nakhla stakeholders.
- Confirm repository ownership, package name availability, issue and private security reporting channels. Review included files for secrets and unwanted assets. Re-run dependency audits.
- Push the reviewed source, inspect CI results and tag the approved revision. Publish notes, ZIP, checksums, licenses and corresponding source.
- Submit the public repository to Packagist, configure secure update hooks and maintainer controls, verify Composer metadata and install the tag in a clean supported host. Test upgrade, rollback and removal.

## خلاصة التحقق

نجحت تجربة التعرف على تسجيل عربي حقيقي في المتصفح، وكذلك الإملاء بعد فصل الشبكة والصفحة مفتوحة. اجتازت الحزمة اختبارات PHP مع ثلاثة تركيبات من Laravel وFilament. لم تُختبر الدقة مع متحدثين سعوديين أو خليجيين في بيئة العمل، ولم تنجح المطابقة الدقيقة في المثالين العدديين بالصوت الاصطناعي. يلزم إبقاء المراجعة البشرية قبل اعتماد السجلات، وإكمال اختبار الأجهزة وFirefox والمراجعة القانونية قبل الاستخدام في بيئة الإنتاج.
