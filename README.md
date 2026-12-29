# Filament Voice Input

[![Packagist](https://img.shields.io/packagist/v/jodeveloper/filament-voice-input?label=Packagist&color=15803d)](https://packagist.org/packages/jodeveloper/filament-voice-input)
[![Filament 4 and 5](https://img.shields.io/badge/Filament-4.x%20%7C%205.x-f59e0b)](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/compatibility.md)
[![PHP](https://img.shields.io/packagist/php-v/jodeveloper/filament-voice-input?label=PHP&color=6478bb)](https://packagist.org/packages/jodeveloper/filament-voice-input)

Fill several Filament fields from one recording or dictate into a single `TextInput` or `Textarea` in **Arabic or English**. TinyASR transcribes speech in the browser, so audio stays on the device.

[**Try the demo**](https://filament-voice-input-demo.jodeveloper8.workers.dev/) · [Watch the recording](https://filament-voice-input-demo.jodeveloper8.workers.dev/#recording) · [Documentation](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/README.md) · [العربية](https://github.com/JoDeveloper/filament-voice-input/blob/main/README.ar.md)

<p align="center">
  <img src="https://raw.githubusercontent.com/JoDeveloper/filament-voice-input/main/docs/screenshots/dictation-en.png" width="592" alt="Live dictation in a Filament text field with a waveform, timer and stop button">
</p>

## Quick start

Use [PHP 8.3+ and Filament 4 or 5](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/compatibility.md). Microphone access requires HTTPS or `localhost`.

### 1. Install the package and speech models

Run these commands from your Laravel project root. Composer installs the package. Artisan publishes the browser files and downloads both language models.

```sh
composer require 'jodeveloper/filament-voice-input:^0.4.1'
php artisan voice-input:install --language=ar --language=en --no-interaction
php artisan voice-input:verify --all
php artisan voice-input:doctor --all
```

For Arabic or English alone, follow the [single-language installation steps](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/installation.md#fresh-installation).

### 2. Register the panel plugin

Import `VoiceInputPlugin` in your panel provider. Add the plugin to the existing `$panel` inside `panel()`.

```php
use JoDeveloper\FilamentVoiceInput\VoiceInputPlugin;

$panel->plugin(VoiceInputPlugin::make());
```

### 3. Enable dictation on a field

Add `->voiceInput()` to a field in your form schema. The optional language picker lets users choose before each recording.

```php
use Filament\Forms\Components\Textarea;

Textarea::make('notes')
    ->voiceInput()
    ->voiceLanguages(['ar', 'en']);
```

Open the form, tap the microphone and choose a language. Text appears as you speak. Tap **Done** in a textarea or **Stop** in a text input. **Cancel** discards the draft. **Undo** restores the previous value.

## Field options

| Field setting | Add after `->voiceInput()` |
| --- | --- |
| Set English as the default | `->voiceLanguage('en')` |
| Review every draft before insertion | `->voiceReviewBeforeInsert()` |
| Append text to the existing value | `->voiceInsertMode('append')` |

Arabic is the default. Omit `->voiceLanguages()` to start recording without a picker. The [dictation language](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/languages.md) is independent of the interface language.

By default, ordinary text goes straight into the field when recording ends. You can review numbers and confirm replacements before inserting them.

[Field permissions](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/filament.md) exclude sensitive, hidden, disabled and read-only fields. Automatic activation skips email fields unless you explicitly enable them.

## Fill multiple fields by voice

Try [English](https://filament-voice-input-demo.jodeveloper8.workers.dev/) or [Arabic](https://filament-voice-input-demo.jodeveloper8.workers.dev/ar/) without a microphone. Choose **Use example**, then **Review fields**. Check the name, price, quantity and notes, then choose **Apply selected**. Replacing an existing value takes an extra check.

In the [voice-to-form example](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/voice-to-form.md), say “Name Rose, price 12, quantity 3” to fill three fields. Review the values, apply the changes you want, then save the form.

## Deployment and offline use

- **New release directory** — Git excludes generated files in `public/vendor/filament-voice-input`. [Restore or install the models](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/installation.md#preserve-models-across-deployments) before serving traffic. Use `--model-path` for a local copy.
- **Upgrades** — [Refresh the browser files](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/installation.md#upgrading-from-v031) with `--no-model` only when the models are already in place. This flag skips model installation entirely.
- **Offline dictation** — [Load each language](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/offline.md) while online and keep the page open. Reconnect before inserting the draft into a Livewire field.

[Repair missing models](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/installation.md#recover-missing-or-damaged-files) · [Troubleshooting](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/troubleshooting.md) · [Privacy](https://github.com/JoDeveloper/filament-voice-input/blob/main/PRIVACY.md) · [Changelog](https://github.com/JoDeveloper/filament-voice-input/blob/main/CHANGELOG.md)

---

[GPL-3.0-or-later](https://github.com/JoDeveloper/filament-voice-input/blob/main/LICENSE) · [Third-party notices](https://github.com/JoDeveloper/filament-voice-input/blob/main/THIRD_PARTY_NOTICES.md) · [TinyASR source and build instructions](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/wasm.md)
