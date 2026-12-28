# Enterprise deployment

This guide describes a self-hosted installation for an internal Filament panel
or an air-gapped environment. The browser engine is local to the user's
browser. The Laravel application still needs the host application's normal
network, authentication, Livewire, and database behavior.

## Build and verify once

Build the frontend on a controlled build machine:

```sh
npm ci
npm run build
npm run verify
composer install --no-dev --prefer-dist --classmap-authoritative
```

The generated manifest records the pinned TinyASR revision and digests for the
WASM, worker, AudioWorklet, CSS, and JavaScript assets. The package ships the
small WASM runtime. Install [the selected speech models](languages.md) separately. Each requires about 30–32 MiB plus VAD and runtime files.

## Internal network installation

Follow the [installation guide](installation.md) to install the package from Composer or a verified ZIP. On the staging host, run the asset installation and verification commands.

```sh
php artisan voice-input:install --no-model --publish-config
php artisan voice-input:download ar
php artisan voice-input:verify
php artisan voice-input:doctor
```

Set an internal same-origin path if the application uses a different public
directory:

```php
// config/filament-voice-input.php
'assets' => [
    'base_url' => '/vendor/filament-voice-input',
],
```

The package rejects external asset URLs. Put a reverse
proxy or internal CDN in front of the application only when it preserves the
same origin and the verified bytes.

## Air-gapped installation

Prepare the exact pinned files on a connected, controlled machine. Verify the
hashes in `resources/models.json`, transfer them through the organization's
approved media process, and place them in one directory:

```text
/srv/tinyasr-assets/
├── ar.tzf.gz
├── en-ru-uk.tzf.gz
└── silero_vad.onnx.gz
```

For a bilingual host, install without downloading.

```sh
php artisan voice-input:install --language=ar --language=en \
  --model-path=/srv/tinyasr-assets \
  --publish-config
php artisan voice-input:verify --all
php artisan voice-input:doctor --all
```

The command checks size and SHA-256 before activation. A failed transfer does
not replace a previously verified model. Browser caches are separate from the
server model directory. Users must load the panel and install the model into
their browser cache, or an administrator must provide an application page that
does that explicitly while connected to the internal network.

## Panel registration

```php
use Filament\Panel;
use JoDeveloper\FilamentVoiceInput\VoiceInputPlugin;

public function panel(Panel $panel): Panel
{
    return $panel
        ->plugins([
            VoiceInputPlugin::make()
                ->language('ar')
                ->offline()
                ->showTimer()
                ->showWaveform()
                ->reviewBeforeInsert()
                ->maxDuration(180)
                ->excludeFields(['password', 'token', 'secret', 'api_key']),
        ]);
}
```

Global activation is opt-in. A safer default is to call `->voiceInput()` only
on the fields that have a clear business purpose. Use `->visible($condition)`
on the plugin for panel-wide authorization and a closure on `voiceInput()` for
field-specific authorization.

## Release and operations checklist

* Pin the Composer lock file, TinyASR revision, model version, and asset
  checksums.
* Run `composer audit`, PHP tests, `npm run typecheck`, `npm test`, `npm run
  build`, and `npm run verify` in CI.
* Run `voice-input:verify` after publishing to the production public path.
* Test the panel's CSP, HTTPS, Permissions Policy, dark mode, RTL layout,
  browser cache eviction, and disconnected recognition in each supported
  browser family.
* Confirm that production logs do not contain transcript text or audio data.
* Give operators a model reinstall and browser-cache removal procedure.
* Keep corresponding source and third-party notices available for the
  GPL-covered TinyASR assets. See [licensing](licensing.md).

## ملخص عربي

للنشر الداخلي، ثبّت ملفات الأصول على نفس نطاق تطبيق Filament وشغّل أوامر
`voice-input:verify` و`voice-input:doctor` بعد النشر. في البيئة المعزولة انقل
`ar.tzf.gz` و`silero_vad.onnx.gz` بعد التحقق من SHA-256 ثم استخدم
`--model-path`.

يجب على كل متصفح تثبيت الملفات في Cache Storage حتى يعمل التعرف دون اتصال.
هذا لا يوفر وضعًا كاملًا دون اتصال لتطبيق Laravel أو Livewire. احتفظ بمصدر
TinyASR وإشعارات الترخيص مع حزمة النشر.
