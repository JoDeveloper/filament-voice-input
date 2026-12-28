# Security

## Security model

The package runs recognition in a dedicated Web Worker and keeps audio out of
the Laravel request path. It accepts only same-origin runtime assets by
default, checks the published manifest against the package manifest during
server verification, and checks byte lengths and SHA-256 digests before using
WASM, worker, worklet, or model files. Model installation stages files before
activating the verified revision.

These checks protect the package's asset boundary. They do not make a
compromised application origin trustworthy. An attacker who can replace the
page, JavaScript, manifest, or model can change browser behavior. Protect the
Laravel deployment, asset directory, CSP, administrator account, and release
pipeline.

## Content Security Policy

The exact CSP belongs to the host application and must be tested with its
Filament, Livewire, and asset configuration. A starting point for a same-origin
installation is:

```http
Content-Security-Policy: default-src 'self'; script-src 'self' blob: 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; connect-src 'self'; img-src 'self' data:; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'
```

The isolated Chromium check in `scripts/test-browser-engines.mjs` exercised the script, worker, style and connect directives on the package control with real ASR. Host Alpine and inline panel scripts require separate testing. The verified AudioWorklet uses a blob URL governed by script policy. Review the broader implications of allowing blob scripts in the application.

The package creates a Blob URL for the worker and AudioWorklet from verified
same-origin bytes, so `worker-src blob:` is commonly required. The WASM module
is created with the WebAssembly API. Modern browsers use the more specific
`'wasm-unsafe-eval'` source expression for this capability. Avoid adding
`'unsafe-eval'` unless another host dependency genuinely requires it. CSP
behavior varies by browser and by the rest of the panel, so exercise the panel
with the browser console and a report-only policy before enforcing changes.
See [MDN's CSP reference](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src).

If the host uses a nonce or hash policy for inline scripts, apply that policy
to the package's JSON configuration element and review the generated Filament
head hook. Keep all runtime URLs same-origin.

## Asset and model handling

Use the immutable revision in `resources/models.json`. For a fresh Arabic
installation, run the following checks.

```sh
php artisan voice-input:install --language=ar --no-interaction
php artisan voice-input:verify ar
php artisan voice-input:doctor --language=ar
```

For an [air-gapped deployment](docs/installation.md#offline-installation-and-fresh-release-directories),
stage the verified `silero_vad.onnx.gz` plus `ar.tzf.gz` for Arabic or
`en-ru-uk.tzf.gz` for English and install with `--model-path`.
Keep the previous model until the new revision passes
verification. Do not replace the manifest with a mutable URL or a hash copied
from an untrusted source.

## Field and transcript safety

The browser treats recognized text as plain text and inserts it through the
input or textarea value plus normal `input` and `change` events. It does not use
`innerHTML` for transcript insertion. The host must still validate and escape
the field value when it is rendered or used in a query, notification, export,
or business action.

The package excludes hidden, disabled, read-only, password, secret, token, OTP,
card, and similar fields. Add an explicit exclusion for application-specific
secrets:

```php
Textarea::make('internal_secret')
    ->voiceSensitive()
    ->voiceInput(false);
```

The package has one active microphone session per tab. It does not execute
commands from speech. Spoken punctuation and dictionary replacement are local,
explicit opt-in post-processing features.

## Reporting a vulnerability

Do not include recordings, transcripts, credentials, model files, or production
URLs in a report. Describe the affected package revision, browser, host stack,
minimal reproduction, and whether the issue is in PHP, JavaScript, asset
verification, field insertion, or documentation. Until a project security
contact is published, keep reports private to the repository maintainers.

## ملخص عربي

يتحقق المكوّن من حجم الملفات وSHA-256 قبل تشغيل WASM أو العامل أو النموذج،
ويستخدم مسارًا من نفس المصدر افتراضيًا. هذه الفحوصات لا تحمي الصفحة إذا كان
أصل التطبيق نفسه مخترقًا، لذلك يجب حماية النشر وCSP ومسار الأصول وحسابات
المشرفين.

تحتاج سياسة CSP عادةً إلى `worker-src 'self' blob:` و`'wasm-unsafe-eval'`
مع السماح بالأصول المحلية. اختبر السياسة في لوحة Filament الفعلية قبل تفعيلها.
تعامل مع النص الناتج كنص غير موثوق، ولا تفعّل الإملاء في كلمات المرور أو
الرموز أو بيانات الدفع أو أرقام التحقق.
