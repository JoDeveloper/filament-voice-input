# Filament Voice Input · 0.7.0

The [single-field demo](https://filament-voice-input-demo.jodeveloper8.workers.dev/#dictation) and [Arabic demo](https://filament-voice-input-demo.jodeveloper8.workers.dev/ar/#dictation) show Arabic and English together in the live preview with a brief recognition delay. Say “جرب Zoom ثم Teams من فضلك” or “أريد شراء iPhone 15 Pro باللون الأسود” naturally in one recording. The preview can revise words as audio arrives, and the completed text may include corrections. Review names and numbers.

In [Voice to Form](https://filament-voice-input-demo.jodeveloper8.workers.dev/),
say “Rose, twelve, three” or “ورد، عشرين، ثلاثة”. The empty product name,
price and quantity fields fill as you speak. Stopping applies the final values
through Livewire. Existing values and manual edits remain protected.
Review the form before saving. See [when to review suggestions](voice-to-form.md)
for the exceptions.

Composer installs the runtime, source and license files. For local development, download the full `filament-voice-input-0.7.0.zip` release asset and its checksum or clone the repository. The [installation guide](installation.md) covers both approaches.

The model bundles are unchanged from v0.5.0.
In bilingual mode, audio stays in a temporary in-memory buffer for the
configured recording duration and is cleared after recognition. If one model
is missing, dictation can use the other model and will not recognize the
missing language. Arabic-only field defaults remain unchanged.

See the [upgrade instructions](installation.md#upgrading-to-v070) and the
[language guide](languages.md) for configuration and model requirements.

## Earlier release · 0.4.0

The picker offers Arabic and English. Older language settings resolve to a single choice per language.
[Voice-to-form](voice-to-form.md) lets people review several fields from one recording before applying changes.
Keep the verified models and [refresh the browser files](installation.md#upgrading-to-v050).

Run the current repository checks listed in [CONTRIBUTING](../CONTRIBUTING.md#local-verification) against the release checkout. Test totals change as coverage is updated; the compatibility matrix lists the supported framework combinations.

## Earlier release · 0.3.0

[GitHub release](https://github.com/JoDeveloper/filament-voice-input/releases/tag/v0.3.0) · [Install or upgrade](installation.md) · [Choose languages](languages.md) · [Run the checks locally](../CONTRIBUTING.md#local-verification)

Version 0.3.0 keeps recording and review inside the form. Stop or Done inserts ordinary text by default. See the [upgrade guide](installation.md#upgrading-from-v020) to preserve review for every entry. English and Arabic use the same models as v0.2.0. The source ZIP includes the WebAssembly runtime, underlying source, patch and license notices.

### Inline dictation release checks

| Area | Local checks |
| --- | --- |
| PHP | 56 tests with 291 assertions on each of the three [tested combinations](compatibility.md), plus 3 demo tests |
| Frontend | 397 JavaScript tests, TypeScript, ESLint, asset checks and a clean rebuild |
| Browser | 34 Chromium scenarios, including recorded English and Arabic, offline switching and recovery |
| WASM | Two builds per variant with byte comparison and recognition checks in both languages |

The browser suite feeds recorded audio to a simulated microphone. Its results cover the tested recordings and browsers. For details on recognition errors and physical device limitations, see [Arabic evaluation](preview-0.1.2.md) and [browser support](browser-support.md). Check names and numbers before accepting a transcript.

## Historical report for 0.1.1

The rest of this document records the earlier Arabic-only release. For current commands use the [installation guide](installation.md).

[GitHub release for 0.1.1](https://github.com/JoDeveloper/filament-voice-input/releases/tag/v0.1.1) · [Installation and upgrades](installation.md)

See the [current measurements](recognition.md), [review controls](arabic.md) and [earlier performance study](performance.md). Keep manual review enabled for official records.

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
| Partially implemented | Speech and device evaluation | The current synthetic prompt set is measured as a local regression check. Earlier private development checked a small human-recording sample, but it was not a representative evaluation. Human speech quality, representative speakers, workplace microphones, screen readers and physical mobile testing remain unverified. |
| Implemented and verified | Firefox smoke | Firefox 162.0.1 recognized the CC0 utterance and inserted it in the local demo. See [browser support](browser-support.md) for the isolated profile and audio source. |
| Blocked | Production distribution approval | Proprietary host, model and source-delivery obligations require organizational review. Obtain acceptance on real data, devices and security policy before rollout. |
| Not implemented | Filament 3 support, automatic discovery of private editor state,  automatic model upgrades, full offline Laravel or a background submission queue | The package deliberately limits its runtime to reviewed, local speech recognition. There is no cloud fallback. |

## Source and installation

The workspace root is the standalone `jodeveloper/filament-voice-input` package. PHP lives under `src/`, the UI and inference boundary under `resources/`, generated runtime files in `dist/`, declarations in `types/`, Rust source in `third_party/tinyasr-source.tar.gz`, and build/test helpers under `scripts/`. The separate Laravel application is in `examples/demo/`. The private source ZIP and its SHA-256 checksum are produced under `release/` by [local CI](../CONTRIBUTING.md#local-verification). The archive omits dependencies, local credentials, caches and both trained model files.

1. Follow the [English](../README.md) or [Arabic](../README.ar.md) quick start, or use the [verified ZIP](installation.md#verified-release-zip). The [demo](../examples/demo/README.md) already points at the root package.
2. Publish the runtime and install the model with `php artisan voice-input:install`, or supply the two staged gzip files using `--model-path`. Run `php artisan voice-input:verify` and `php artisan voice-input:doctor`.
3. Add `VoiceInputPlugin::make()->language('ar')->offline()` to the panel. Add `->voiceInput()` to eligible fields. Ordinary dictation inserts inline after Stop. Add `->voiceReviewBeforeInsert()` to fields that need a deliberate edit before insertion. See [all field methods](filament.md), [settings, events and JS APIs](customization.md), [Nakhla](nakhla-integration.md) and [editor registration](editors.md).
4. Open the diagnostics component, verify the cache and try a short recording. Keep the page open to test disconnected recognition. Submission and authorization remain with the host. See [privacy](../PRIVACY.md), [offline behavior](offline.md) and [deployment](enterprise-deployment.md).

## Architecture and upstream pin

The panel renders a same-origin stylesheet, deferred script and JSON configuration. A single tab controller owns a versioned, hash-checked model manager and one recording session. Browser capture is converted to 16 kHz mono Float32 in 640-sample chunks. A dedicated single-threaded SIMD worker runs TinyASR, reconciles streaming and final hypotheses, and passes the result to the selected language processor for insertion or inline review. The adapter checks field identity and contents before mutation. No package callback submits a business action. See [architecture](architecture.md).

The [TinyASR web source](https://github.com/dkaraush/tinyasr/tree/39021c5372df3d311c9968583c60331e03ab097b/web) and the package [registry](../resources/models.json) use revision `39021c5372df3d311c9968583c60331e03ab097b`. The selected GitHub gzip is `ar.tzf.gz` (31,288,207 bytes) with embedded vocabulary. Streaming uses `silero_vad.onnx.gz` (1,936,861 bytes). Portable WASM is 885,977 bytes. A fresh install selects the 874,402-byte relaxed SIMD variant when supported. The [Hugging Face mirror](https://huggingface.co/TelegramMessenger/TinyASR/tree/7a22af6ecb5b28aab96afb92be6b528b079a4d7d/models) uses a different compressed stream with matching decompressed Arabic data. Deploy the exact bytes and digests listed in [licensing](licensing.md).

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
| Arabic recognition | [Synthetic measurements](benchmarks.md) cover ten prompts and numeric checks. They do not estimate human-speech accuracy. |
| Terms and numbers | Keep review enabled. Recognition can miss names or digits, including entire values. |

## Actual interface

[Form](screenshots/form.png) · [Recording](screenshots/recording.png) · [Review](screenshots/review.png) · [Dark mobile viewport](screenshots/mobile-dark.png) · [Verified cache](screenshots/diagnostics.png)

![Arabic review screen](screenshots/review.png)

## Release and deployment for 0.1.1

- The 0.1.1 GitHub release included a checked source ZIP and SHA-256 file. Model weights were installed separately.
- Run [local CI](../CONTRIBUTING.md#local-verification) and dependency audits before each release. Test installation, upgrade and rollback in an isolated host. Retain the previous package, matching assets and application lock file for rollback.
- Review [licensing and notices](licensing.md) with the organization responsible for deploying the application. Check the requirements for delivering the browser runtime, models and corresponding source.
- Before production rollout, validate representative speech, mobile hardware, assistive technology, panel CSP, real permission prompts and long recordings in staging. Agree on acceptance criteria for names and numbers with users.

## خلاصة التحقق

اجتازت الحزمة اختبارات PHP على ثلاث تركيبات من Laravel وFilament. نجح الإملاء بالعربية دون اتصال بعد تجهيز الملفات وإبقاء الصفحة مفتوحة. تطابقت القيم العددية في عشر عبارات بصوت اصطناعي عند اختبارها بصوت صافٍ ثم مع ضوضاء، أي في ٢٠ حالة من أصل ٢٠. لا تكفي هذه النتائج لتقدير دقة الأرقام في كلام المستخدمين الفعلي. تحقّق من الأرقام والأسماء مع المتحدث واختبر أجهزة العمل قبل النشر في بيئة الإنتاج.
