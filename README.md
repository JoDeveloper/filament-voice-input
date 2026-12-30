# Filament Voice Input

[![Packagist](https://img.shields.io/packagist/v/jodeveloper/filament-voice-input?label=Packagist&color=15803d)](https://packagist.org/packages/jodeveloper/filament-voice-input)
[![Filament 4 and 5](https://img.shields.io/badge/Filament-4.x%20%7C%205.x-f59e0b)](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/compatibility.md)
[![PHP](https://img.shields.io/packagist/php-v/jodeveloper/filament-voice-input?label=PHP&color=6478bb)](https://packagist.org/packages/jodeveloper/filament-voice-input)

Fill several Filament fields from one recording, or dictate into one `TextInput` or `Textarea` in Arabic, English, or both in the same recording. With both built-in language models enabled and installed, TinyASR recognizes Arabic and English together without a language picker. Audio stays on the device.

[**Try Voice to Form**](https://filament-voice-input-demo.jodeveloper8.workers.dev/) · [Try single-field dictation](https://filament-voice-input-demo.jodeveloper8.workers.dev/#dictation) · [Documentation](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/README.md) · [العربية](https://github.com/JoDeveloper/filament-voice-input/blob/main/README.ar.md)

<p align="center">
  <img src="https://raw.githubusercontent.com/JoDeveloper/filament-voice-input/main/docs/screenshots/dictation-en.png" width="592" alt="Live dictation in a Filament text field with a waveform, timer and stop button">
</p>

## Quick start

Use [PHP 8.3+ and Filament 4 or 5](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/compatibility.md). Microphone access requires HTTPS or `localhost`.

### 1. Install the package and speech models

Run these commands from your Laravel project root. Composer installs the package.
Artisan publishes the browser files and downloads both language models, their
voice activity detector files, and TinyLID for short English name detection in
Arabic speech.

```sh
composer require 'jodeveloper/filament-voice-input:^0.7.0'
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

Add `->voiceInput()` to a field in your form schema. To dictate Arabic and English in the same recording, configure both languages on the plugin or field and install both model bundles. For example

```php
use Filament\Forms\Components\Textarea;

Textarea::make('notes')
    ->voiceInput()
    ->voiceLanguages(['ar', 'en']);
```

To enable both languages across a panel, use `VoiceInputPlugin::make()->languages(['ar', 'en'])`. Install both models. Arabic and English appear together as you speak, without switching languages or pausing around product names. The preview can lag briefly and revise words as you continue.

## Field options

| Field setting | Add after `->voiceInput()` |
| --- | --- |
| Set English as the default | `->voiceLanguage('en')` |
| Review every draft before insertion | `->voiceReviewBeforeInsert()` |
| Append text to the existing value | `->voiceInsertMode('append')` |

With the default configuration, Arabic is the default and omitting `->voiceLanguages()` keeps dictation Arabic-only. Configure and install `ar` and `en` on the panel or field to enable bilingual dictation. The [language guide](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/languages.md) covers model fallback and review.

By default, ordinary text goes straight into the field when recording ends. You can review numbers and confirm replacements before inserting them.

[Field permissions](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/filament.md) exclude sensitive, hidden, disabled and read-only fields. Automatic activation skips email fields unless you explicitly enable them.

## Fill multiple fields by voice

Open the [English](https://filament-voice-input-demo.jodeveloper8.workers.dev/) or [Arabic](https://filament-voice-input-demo.jodeveloper8.workers.dev/ar/) demo and choose **Start recording**. Say the **product name, price and quantity** in order. Try “Rose, twelve, three” or “Blue Rose، عشرين، ثلاثة”. You can skip the field names and currency.

Watch the empty fields fill as you speak. Choose **Done** to apply the values, then check the form before saving. Existing values and manual edits stay protected. To try it without a microphone, choose **Use example**, **Review fields**, then **Apply selected**.

For individual fields, say “price twenty, quantity three”. See the [Voice to Form guide](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/voice-to-form.md) for field configuration, mixed speech and review.

**Single field.** Try “جرب Zoom ثم Teams من فضلك” or “أريد شراء iPhone 15 Pro باللون الأسود” in the [live demo](https://filament-voice-input-demo.jodeveloper8.workers.dev/#dictation). Watch both languages appear while recording. Check names and numbers in the finished text.

## Deployment and offline use

- **New release directory** — Git excludes generated files in `public/vendor/filament-voice-input`. [Restore or install the models](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/installation.md#preserve-models-across-deployments) before serving traffic. Use `--model-path` for a local copy.
- **Upgrades** — [Upgrade to v0.7.0](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/installation.md#upgrading-to-v070). Both-language single-field dictation and Voice to Form use the same installed model bundles as v0.5.0.
- **Offline dictation** — [Load each language](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/offline.md) while online and keep the page open. Reconnect before inserting the draft into a Livewire field.

[Repair missing models](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/installation.md#recover-missing-or-damaged-files) · [Troubleshooting](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/troubleshooting.md) · [Privacy](https://github.com/JoDeveloper/filament-voice-input/blob/main/PRIVACY.md) · [Changelog](https://github.com/JoDeveloper/filament-voice-input/blob/main/CHANGELOG.md)

---

[GPL-3.0-or-later](https://github.com/JoDeveloper/filament-voice-input/blob/main/LICENSE) · [Third-party notices](https://github.com/JoDeveloper/filament-voice-input/blob/main/THIRD_PARTY_NOTICES.md) · [TinyASR source and build instructions](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/wasm.md)
