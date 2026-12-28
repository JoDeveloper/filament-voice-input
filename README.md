# Filament Voice Input

[العربية](README.ar.md) · [Demo](examples/demo/README.md) · [Installation guide](docs/installation.md) · [v0.1.1 release](https://github.com/JoDeveloper/filament-voice-input/releases/tag/v0.1.1)

Add English and Arabic dictation to Filament `TextInput` and `Textarea` fields. TinyASR runs in a WebAssembly worker in the browser. Audio stays on the device. Users can review, edit, insert and undo text.

**Private v0.2.0 preview** · English is available in this checkout and the [local preview ZIP](docs/installation.md#private-preview). The [v0.1.1 quick start](#quick-start) installs the Arabic-only stable release.

| Dictate in a Filament form | Review before inserting |
| --- | --- |
| [![Arabic dictation with a live transcript](docs/screenshots/recording.png)](docs/screenshots/recording.png) | [![Editable Arabic transcript in the review dialog](docs/screenshots/review.png)](docs/screenshots/review.png) |

## Requirements

- **PHP 8.3+** with a [tested framework combination](docs/compatibility.md) below.
- **HTTPS or localhost** with microphone permission, WebAssembly SIMD, Workers, Web Audio, AudioWorklet, Web Crypto and gzip decompression. Offline reuse also needs Cache Storage. See [browser support](docs/browser-support.md).

| Laravel | Filament | Livewire |
| --- | --- | --- |
| 12 | 4 | 3 |
| 12 or 13 | 5 | 4 |

## Try English and Arabic

Use the [local demo](examples/demo/README.md) or install the [private preview](docs/installation.md#private-preview) in your Laravel app. Install both models on the server and register the panel plugin as in step 2 below.

```sh
php artisan voice-input:install --language=ar --language=en
php artisan voice-input:verify --all
```

```php
use Filament\Forms\Components\Textarea;

Textarea::make('notes')
    ->voiceInput()
    ->voiceLanguages(['ar', 'en', 'ar-Gulf', 'ar-SD'])
    ->voiceReviewBeforeInsert();
```

The user chooses a language before recording. For an English-only field on a default panel, use `->voiceLanguage('en')`. Arabic remains the default for existing applications. Each browser caches the selected model independently. See [language settings and English commands](docs/languages.md).

## Quick start

### 1. Install the package and model

Run these commands in your Laravel application root. Composer needs read access to the private GitHub repository. For an offline server or a ZIP installation, follow the [installation guide](docs/installation.md).

```sh
composer config repositories.voice-input vcs https://github.com/JoDeveloper/filament-voice-input.git
composer require 'jodeveloper/filament-voice-input:0.1.1'
php artisan voice-input:install
php artisan voice-input:verify
php artisan voice-input:doctor
```

Accept the download prompt to install the Arabic model (29.84 MiB) and voice activity detector (1.85 MiB) on your server. The package includes the compiled browser assets. You can skip the npm build.

### 2. Register the panel plugin

Import `VoiceInputPlugin` at the top of your panel provider. Add the plugin to the existing `$panel` inside `panel()` before returning it.

```php
use JoDeveloper\FilamentVoiceInput\VoiceInputPlugin;

$panel->plugin(
    VoiceInputPlugin::make()
        ->language('ar-SA')
        ->offline()
        ->reviewBeforeInsert()
);
```

Use `ar` for general Arabic. The regional codes `ar-SA`, `ar-KW`, `ar-AE`, `ar-BH`, `ar-OM` and `ar-QA` select a shared Gulf Arabic profile using the same model.

For Sudanese Arabic, use `->voiceLanguage('ar-SD')`. To let the user choose before each recording, add `->voiceLanguages(['ar', 'ar-Gulf', 'ar-SD'])`. All three share one model download. See [dialect selection and number review](docs/arabic.md).

### 3. Enable a field

Add this field to your form schema. For an existing text field, add just `->voiceInput()` to its method chain.

```php
use Filament\Forms\Components\Textarea;

Textarea::make('notes')
    ->label('الملاحظات')
    ->voiceInput()
    ->voiceInsertMode('append')
    ->rows(4);
```

Use `->voiceInsertMode('cursor')` to insert at the cursor or replace a selection. Override the panel language per field with `->voiceLanguage('ar')`. Mark confidential fields with `->voiceSensitive()` to exclude them. See [field options and permissions](docs/filament.md).

### 4. Try a recording

Select the microphone beside **الملاحظات**, grant access and speak. Stop recording, edit the transcript and choose **Insert text** to append it to the notes. Use **Undo** to revert the insertion.

When the recognizer returns two readings for an identifier, compare them and restore the first if needed. You can convert a suggested phrase such as `مئة وخمسون ألف` to `150000` before insertion. **Check names, amounts and identifiers with the speaker.** An entire value can be missed. [See the number review screen](docs/screenshots/identifier-review.png) and [recognition results](docs/recognition.md).

## Privacy and offline use

On first use the browser fetches and verifies the model and runtime from your application. Once cached, dictation works offline while the page stays open. Edit or copy the transcript before leaving. Reconnect and select **Insert text** to update the form.

The package does not upload audio or persist recordings or drafts. Livewire can send **inserted text** immediately when the field is live. See [privacy](PRIVACY.md), [offline behavior](docs/offline.md) and [security settings](SECURITY.md).

## Troubleshooting

Add `<x-filament-voice-input::diagnostics />` to an access-controlled panel view to check microphone access, browser support and the model cache.

| Symptom | First check |
| --- | --- |
| No microphone button | Register the plugin in the active panel and enable an eligible, editable field. |
| Recording cannot start | Check HTTPS and the site's microphone permission. |
| Model verification fails | Run `php artisan voice-input:verify`. Check that the server serves the original gzip files unchanged. |
| Offline use fails after an upgrade | Reopen the panel online and verify the updated cache in diagnostics. |

## Guides

- [Installation, upgrades and removal](docs/installation.md) · [Troubleshooting](docs/troubleshooting.md) · [Deployment](docs/enterprise-deployment.md)
- [Arabic processing](docs/arabic.md) · [Editor adapters](docs/editors.md) · [Configuration and events](docs/customization.md) · [Nakhla examples](docs/nakhla-integration.md)
- [Architecture](docs/architecture.md) · [Performance](docs/performance.md) · [Local CI](CONTRIBUTING.md#local-verification) · [Verification report](docs/delivery.md) · [Changelog](CHANGELOG.md)

## License

[GPL-3.0-or-later](LICENSE). The package includes the [TinyASR Rust source](third_party/tinyasr-source.tar.gz), [streaming patch](third_party/tinyasr-streaming.patch) and [WASM build instructions](docs/wasm.md). Model files are installed separately. Review the [third-party notices](THIRD_PARTY_NOTICES.md) and [licensing guide](docs/licensing.md) before distribution or integration into a proprietary application.
