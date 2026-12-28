# Filament Voice Input

[العربية](README.ar.md) · [Quick start](#quick-start) · [Demo](examples/demo/README.md) · [Language settings](docs/languages.md) · [Installation guide](docs/installation.md)

**English and Arabic dictation for Filament forms.** Add a microphone to `TextInput` and `Textarea` fields. TinyASR transcribes speech in the browser using WebAssembly. Audio stays on the device. Users can review and edit a transcript before inserting it, then undo the insertion.

| Version | Dictation languages | How to try it |
| --- | --- | --- |
| **v0.2.0-alpha.1** · Private preview | English and Arabic, including Gulf and Sudanese profiles | [Local demo](examples/demo/README.md) or the private `main` branch |
| **[v0.1.1](https://github.com/JoDeveloper/filament-voice-input/releases/tag/v0.1.1)** · Stable | Arabic | Install the tagged release |

The interface follows your Laravel locale. The recording language is a separate setting. Each language model is cached independently for [offline dictation](docs/offline.md).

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

## Quick start

### 1. Choose a version

Run this command from your Laravel application root, then choose **one** of the two installation options below. Composer needs read access to the private repository. For a ZIP or an offline server, see the [installation guide](docs/installation.md).

```sh
composer config repositories.voice-input vcs https://github.com/JoDeveloper/filament-voice-input.git
```

**English and Arabic · private preview**

Use `dev-main` to test the current development branch. Commit your application's `composer.lock` to keep the tested revision.

```sh
composer require 'jodeveloper/filament-voice-input:dev-main'
php artisan voice-input:install --language=ar --language=en
php artisan voice-input:verify --all
php artisan voice-input:doctor --all
```

For English alone, use only `--language=en` during installation. Replace `--all` with `--language=en` in both checks and set `->language('en')` in the panel below.

**Arabic · stable v0.1.1**

```sh
composer require 'jodeveloper/filament-voice-input:0.1.1'
php artisan voice-input:install
php artisan voice-input:verify
php artisan voice-input:doctor
```

Accept the download prompt to install the selected models on your server. Arabic uses 29.84 MiB and English uses 31.85 MiB. Both share a 1.85 MiB voice activity detector. The browser assets are prebuilt, so you can skip the npm build.

### 2. Register the panel plugin

In your panel provider, import `VoiceInputPlugin` and add it to the existing `$panel` inside `panel()`. Both versions default to Arabic.

```php
use JoDeveloper\FilamentVoiceInput\VoiceInputPlugin;

$panel->plugin(
    VoiceInputPlugin::make()
        ->language('ar')
        ->offline()
        ->reviewBeforeInsert()
);
```

### 3. Enable a field

Add `->voiceInput()` to an editable text field. This example works with both versions.

```php
use Filament\Forms\Components\Textarea;

Textarea::make('notes')
    ->label('الملاحظات')
    ->voiceInput()
    ->voiceInsertMode('append')
    ->rows(4);
```

**In the bilingual preview**, use this field instead to let users choose a language before each recording.

```php
use Filament\Forms\Components\Textarea;

Textarea::make('notes')
    ->label('الملاحظات')
    ->voiceInput()
    ->voiceLanguages(['ar', 'en', 'ar-Gulf', 'ar-SD'])
    ->voiceInsertMode('append')
    ->rows(4);
```

For an English-only field on a default panel, add `->voiceLanguage('en')` in place of `->voiceLanguages(...)`. See [English commands and regional tags](docs/languages.md).

For Arabic, `ar` selects general Arabic, `ar-Gulf` selects the Gulf profile and `ar-SD` selects Sudanese Arabic. All three share one model download. See [Arabic profiles and number review](docs/arabic.md).

Use `->voiceInsertMode('cursor')` to insert at the cursor or replace a selection. Mark confidential fields with `->voiceSensitive()` to exclude them. See [field options and permissions](docs/filament.md).

### 4. Try a recording

Select the microphone beside **الملاحظات**, grant access and speak. Stop recording, edit the transcript and choose **Insert text** to append it to the notes. Use **Undo** to revert the insertion.

English dictation flags number words for review and leaves the wording intact. In Arabic, you can convert a suggested phrase such as `مئة وخمسون ألف` to `150000` before insertion. If two readings appear for an identifier, compare them and restore the first if needed. **Check names, amounts and identifiers with the speaker.** An entire value can be missed. See the [number review screen](docs/screenshots/identifier-review.png) and [recognition results](docs/recognition.md).

## Privacy and offline use

Before going offline, open the panel online and load each language you need. The browser verifies the selected model and runtime from your application. Once cached, dictation works offline while the page stays open. Edit or copy the transcript before leaving. Reconnect and select **Insert text** to update the form.

The package does not upload audio or persist recordings or drafts. Livewire can send **inserted text** immediately when the field is live. See [privacy](PRIVACY.md), [offline behavior](docs/offline.md) and [security settings](SECURITY.md).

## Troubleshooting

Add `<x-filament-voice-input::diagnostics />` to an access-controlled panel view to check microphone access, browser support and the model cache.

| Symptom | First check |
| --- | --- |
| No microphone button | Register the plugin in the active panel and enable an eligible, editable field. |
| Recording cannot start | Check HTTPS and the site's microphone permission. |
| Model verification fails | Run `php artisan voice-input:verify ar` for Arabic or `php artisan voice-input:verify en` for English. Check that the server serves the original gzip files unchanged. |
| Offline use fails after an upgrade | Reopen the panel online and verify the updated cache in diagnostics. |

## Guides

- [Installation, upgrades and removal](docs/installation.md) · [Troubleshooting](docs/troubleshooting.md) · [Deployment](docs/enterprise-deployment.md)
- [Arabic processing](docs/arabic.md) · [Editor adapters](docs/editors.md) · [Configuration and events](docs/customization.md) · [Nakhla examples](docs/nakhla-integration.md)
- [Architecture](docs/architecture.md) · [Performance](docs/performance.md) · [Local CI](CONTRIBUTING.md#local-verification) · [v0.1.1 verification](docs/delivery.md) · [Changelog](CHANGELOG.md)

## License

[GPL-3.0-or-later](LICENSE). The package includes the [TinyASR Rust source](third_party/tinyasr-source.tar.gz), [streaming patch](third_party/tinyasr-streaming.patch) and [WASM build instructions](docs/wasm.md). Model files are installed separately. Review the [third-party notices](THIRD_PARTY_NOTICES.md) and [licensing guide](docs/licensing.md) before distribution or integration into a proprietary application.
