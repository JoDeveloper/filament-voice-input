# Filament Voice Input

[العربية](README.ar.md) · [Demo](examples/demo/README.md) · [Verification report](docs/delivery.md) · [Licensing](docs/licensing.md)

Dictate Arabic into Filament forms, review the transcript, then insert it at the cursor or append it to existing text. The page runs TinyASR locally in a Web Worker. The browser requests the microphone only after a user action. No speech service, telemetry endpoint or audio upload is involved.

**Private Arabic recognition preview v0.1.1-alpha.2.** Use `->voiceLanguage('ar-SA')` for Gulf speech or `->voiceLanguage('ar')` for general Arabic. Both use the same local model. See the [recognition results](docs/recognition.md) and [review behavior](docs/arabic.md).

The review dialog checks both the original and the processed text. It shows the first reading when a local second pass proposes a different identifier. You can restore that reading or edit the result. Select a spoken number to convert it to digits, then confirm insertion separately. Check names, amounts and identifiers with the speaker. A completely omitted value can go undetected.

![Arabic review in the Filament 5 demo](docs/screenshots/review.png)

The [performance report](docs/performance.md) explains startup timings, optional worker preload and the two WASM builds. The microphone always waits for an explicit action. Keep the private v0.1.0 archive available for rollback.

## Install in an application

Use PHP 8.3 or newer, subject to the host framework requirements. The verified PHP combinations are Laravel 12 with Filament 4 / Livewire 3 or Filament 5 / Livewire 4, and Laravel 13 with Filament 5 / Livewire 4. The locked development environment uses PHP 8.4. See the [compatibility report](docs/compatibility.md). The browser needs HTTPS or loopback, WebAssembly SIMD, Workers, Web Audio, AudioWorklet, microphone permission, Web Crypto and gzip decompression. Cache Storage enables offline reuse.

This build is available locally and has no Packagist release. Place the extracted package in `packages/jodeveloper/filament-voice-input` under the Laravel application root. From the application root, register the [path repository](docs/installation.md) and install the local copy.

```sh
composer config repositories.voice-input '{"type":"path","url":"packages/jodeveloper/filament-voice-input","options":{"versions":{"jodeveloper/filament-voice-input":"0.1.1-alpha.2"}}}'
composer require 'jodeveloper/filament-voice-input:0.1.1-alpha.2'
php artisan voice-input:install --no-model
php artisan voice-input:download ar
php artisan voice-input:verify
php artisan voice-input:doctor
```

Alternatively run `php artisan voice-input:install` and accept the model prompt. Use `--publish-config` on first setup to customize settings. For an air-gapped deployment use `php artisan voice-input:install --model-path=/srv/tinyasr-assets` with the two verified gzip files. No npm build is required in a consuming application.

Package contributors can run `composer verify` for [local CI](CONTRIBUTING.md#local-verification). The full stability run uses `composer verify -- --full`.

## Add the plugin and choose fields

In the panel provider, include the plugin in the existing configuration.

```php
use JoDeveloper\FilamentVoiceInput\VoiceInputPlugin;

$panel->plugin(
    VoiceInputPlugin::make()->language('ar')->offline()->reviewBeforeInsert()
);
```

In a form schema, keep using Filament's own fields and validation.

```php
use Filament\Forms\Components\TextInput;
use Filament\Forms\Components\Textarea;
use JoDeveloper\FilamentVoiceInput\Forms\Components\VoiceTextarea;

TextInput::make('title')->label('عنوان المهمة')->voiceInput();
Textarea::make('notes')->label('الملاحظات')
    ->voiceInput(fn (): bool => auth()->user()?->can('useVoiceInput') ?? false)
    ->voiceInsertMode('append')->voiceMaxDuration(180);
VoiceTextarea::make('description')->language('ar')->offline()->rows(6);
```

Add `<x-filament-voice-input::diagnostics />` to a trusted panel view for downloads, verification, removal, microphone checks and browser readiness. See [all field methods](docs/filament.md), [global opt-in and settings](docs/customization.md) and [Nakhla examples](docs/nakhla-integration.md).

## How offline recognition works

The first use verifies and caches the same-origin Arabic model (29.84 MiB compressed), Silero VAD, WASM, worker and worklet. With that cache ready and the application page available, dictation continues offline. Edit or copy the review text before navigating away. Reconnect and explicitly insert to update the form. Livewire, authentication, saving and navigation depend on the host. A live field can send **inserted text** immediately. See [offline behavior](docs/offline.md), [privacy](PRIVACY.md) and [CSP](SECURITY.md).

## Guides

| Goal | Read |
| --- | --- |
| Prepare a deployment, update or uninstall | [Installation](docs/installation.md), [enterprise deployment](docs/enterprise-deployment.md) |
| Tune Arabic behavior and editors | [Arabic processing](docs/arabic.md), [editor adapters](docs/editors.md), [extension API](docs/customization.md) |
| Check devices and diagnose errors | [Browser matrix](docs/browser-support.md), [troubleshooting](docs/troubleshooting.md) |
| Audit or rebuild | [Architecture](docs/architecture.md), [WASM source build](docs/wasm.md), [tests and CI](CONTRIBUTING.md) |
| Review evidence and publication gates | [Measurements](docs/benchmarks.md), [delivery checklist](docs/delivery.md), [changes](CHANGELOG.md) |

## License

The package uses [GPL-3.0-or-later](LICENSE). Every distribution includes the [Rust source](third_party/tinyasr-source.tar.gz) and [rebuild instructions](docs/wasm.md) alongside the prebuilt WASM. Model files are installed separately. See the [pinned TinyASR source](https://github.com/dkaraush/tinyasr/tree/39021c5372df3d311c9968583c60331e03ab097b), [notices](THIRD_PARTY_NOTICES.md) and [licensing guide](docs/licensing.md). Obtain organizational review of browser delivery, model terms, source availability and any proprietary application integration before distributing to users.
