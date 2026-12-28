# Troubleshooting

## The microphone button is missing

Confirm that the field is a `TextInput`, `Textarea`, `VoiceTextInput`, or
`VoiceTextarea`, and that the field calls `->voiceInput()`. Global activation
requires `enableForAllTextInputs()` or `enableForAllTextareas()` for the corresponding field type. All fields must pass safety checks. The dedicated components are enabled by default.

Inspect the rendered wrapper for `data-voice-input`. If it is absent, check
that the plugin is registered on the current panel and that the field is not
hidden, disabled, read-only, password-like, or marked sensitive. A false
authorization closure intentionally removes the control.
Automatic activation also skips email inputs. An eligible email field can
opt in explicitly with `->voiceInput()`.

## The page says the browser is unsupported

The engine requires a secure context, WebAssembly, `Worker`, `AudioWorklet`,
and `getUserMedia`. Use HTTPS, including on a device used for testing. The
browser diagnostics panel identifies the failed capability. A host iframe also
needs an appropriate Permissions Policy for the microphone.

## Permission denied or microphone unavailable

Allow the microphone for the exact panel origin in the browser settings. Check
that another application is not holding the device, that the operating system
has granted browser microphone access, and that the selected input is present.
Use the diagnostics panel's explicit microphone test. The package never asks
for permission while a page is merely loading.

## The model is missing, corrupted, or outdated

Check the deployed runtime and Arabic bundle on the server. For English
replace `ar` with `en`. Use `--all` only if both bundles are expected.

```sh
php artisan voice-input:models
php artisan voice-input:verify ar
php artisan voice-input:doctor --language=ar
```

If the browser reports missing server files (HTTP 404 or 410), check that
the web server serves the verified files under `public/vendor/filament-voice-input`.
Refresh missing runtime files with `php artisan voice-input:install --no-model --force`.
That skips all model downloads. To restore missing or damaged Arabic files
from the pinned source, run the following commands.

```sh
php artisan voice-input:download ar --force
php artisan voice-input:verify ar
```

For a network failure, reconnect and retry. If browser verification fails
despite a successful server check, make sure the web server returns the
original compressed bytes and does not decompress the model files.

In diagnostics, select the affected language and verify or download its model. For English, confirm `php artisan voice-input:verify en` succeeds on the server. A `missing` state means the current browser cache does not contain all
verified files. `corrupted` means a cached byte count or digest does not match.
`outdated` means the cache belongs to an older model revision. Browser storage
may be evicted, so a reinstall can be required even when the server is healthy.

For a server-side air-gapped installation, use:

```sh
php artisan voice-input:install \
  --model-path=/srv/tinyasr-assets \
  --force
php artisan voice-input:verify
```

## CSP or worker errors

Check the browser console for a blocked `voice-input.js`, worker Blob URL,
AudioWorklet, or WASM compilation. The host policy usually needs same-origin
scripts and styles, `worker-src 'self' blob:`, and the WebAssembly permission
`'wasm-unsafe-eval'`. Review [the security guide](../SECURITY.md) and test a
report-only policy first. Do not add broad external origins to make an
air-gapped deployment pass.

## Recognition starts but no text appears

Speak near the selected microphone and wait for the processing/review state.
The TinyASR contract is mono 16 kHz Float32 PCM. The package resamples browser
input locally and sends bounded 640-sample blocks to the worker. A silence-only
clip produces `noSpeech`. A recording that reaches `voiceMaxDuration()` is
preserved and shown for review.

Use `voiceDebug()` only during development. It prints a stable error code, not
the transcript or audio. For a real-engine smoke test outside the browser:

```sh
node --experimental-strip-types scripts/run-tinyasr.mjs \
  tests/Fixtures/audio/arabic_cc0_almais_16khz.wav
```

That fixture is a one-word CC0 recording. It verifies the local TinyASR path;
it is not an accuracy claim for Saudi dialects or enterprise vocabulary.

## Text was not inserted

The inline review keeps the existing value and requires an explicit insert
action. Ordinary dictation inserts when Stop or Done is used and can be undone from
the toast. Check the selected insertion mode and the field's `maxlength`. The
adapter refuses insertion when the field changed during recording, was
removed, became hidden, or is no longer eligible. Copy the reviewed transcript
before navigating away.

When the browser is disconnected, an inline transcript can be reviewed and
copied, but insertion is intentionally blocked by the current UI so the host's
normal Livewire state cannot be mistaken for a working offline form submission.

## Livewire or repeater behavior

The package binds a session to the original field identity and dispatches normal
`input` and `change` events on insertion. If Livewire replaces a field while it
is recording, the session is cancelled. Check that the field has a stable
`wire:key` in dynamically reordered repeaters and that the host does not
replace the entire form during the review step.

## English is missing or transcribes in Arabic

English requires [v0.2.0 or later](languages.md). Check the application language settings, the field's `voiceLanguage` or `voiceLanguages` options and the selected speech language. Changing the interface locale alone does not select another speech model. Republish matching browser assets after upgrading, then prepare the English cache while online.

## Arabic text, numbers, and punctuation

Normalization is conservative. Dictionary replacements and spoken punctuation
are local post-processing, and both are opt-in. Contract numbers, acronyms,
proper nouns, and mixed Arabic/English text should be reviewed. The benchmark
documents current synthetic results and known numeric/acronym limitations.

## ملخص عربي

إذا لم يظهر زر الميكروفون فتحقق من أن الحقل `TextInput` أو `Textarea` ويستخدم
`->voiceInput()`، وأنه ليس مخفيًا أو للقراءة فقط أو حساسًا. يحتاج المتصفح إلى
HTTPS وWebAssembly وAudioWorklet وإذن الميكروفون.

إذا كان النموذج مفقودًا أو تالفًا استخدم لوحة التشخيص لتنزيله والتحقق منه، ثم
شغّل `php artisan voice-input:verify` على الخادم. يحافظ الإلغاء على النص
الأصلي، ويُعرض النص للتدقيق قبل الإدراج. راجع الأرقام والأسماء المختلطة
بالعربية والإنجليزية يدويًا.
