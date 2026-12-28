# Filament Voice Input

[![Packagist](https://img.shields.io/packagist/v/jodeveloper/filament-voice-input?label=Packagist&color=15803d)](https://packagist.org/packages/jodeveloper/filament-voice-input)
[![Total Packagist downloads](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagist.org%2Fpackages%2Fjodeveloper%2Ffilament-voice-input%2Fstats.json&query=%24.downloads.total&label=Downloads&color=2563eb)](https://packagist.org/packages/jodeveloper/filament-voice-input/stats)
[![Filament 4 and 5](https://img.shields.io/badge/Filament-4.x%20%7C%205.x-f59e0b)](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/compatibility.md)
[![PHP](https://img.shields.io/packagist/php-v/jodeveloper/filament-voice-input?label=PHP&color=6478bb)](https://packagist.org/packages/jodeveloper/filament-voice-input)
[![License](https://img.shields.io/packagist/l/jodeveloper/filament-voice-input?label=License&color=64748b)](https://github.com/JoDeveloper/filament-voice-input/blob/main/LICENSE)

Add **English and Arabic dictation** to Filament `TextInput` and `Textarea` fields. TinyASR turns speech into text in the browser using WebAssembly. Audio stays on the device.

In the next free release, the transcript appears after **Stop** or **Done**.
The separate paid **Pro** package adds live transcription as you speak and
fills multiple fields from one Arabic or English recording. Pro is in development.

[العربية](https://github.com/JoDeveloper/filament-voice-input/blob/main/README.ar.md) · [Documentation](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/README.md) · [Changelog](https://github.com/JoDeveloper/filament-voice-input/blob/main/CHANGELOG.md)

## Live demo

[**Try inline dictation**](https://filament-voice-input-demo.jodeveloper8.workers.dev/) · [Watch the 12-second recording](https://filament-voice-input-demo.jodeveloper8.workers.dev/#recording) · [v0.3.1 release notes](https://github.com/JoDeveloper/filament-voice-input/blob/main/CHANGELOG.md)

The video shows the live preview included in earlier releases through v0.3.1.
You can watch it without granting microphone access.

## Quick start

Use [Filament 4 or 5 with PHP 8.3+](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/compatibility.md). The microphone requires HTTPS or localhost.

### 1. Install the package and models

```sh
composer require 'jodeveloper/filament-voice-input:^0.3.1'
php artisan voice-input:install --language=ar --language=en --no-interaction
php artisan voice-input:verify --all
php artisan voice-input:doctor --all
```

This installs both languages without a prompt. For Arabic alone, use the
[Arabic-only commands](#install-arabic-only). The defaults require no published
configuration, extra service provider or custom JavaScript.

### 2. Register the plugin

Import `VoiceInputPlugin` in your panel provider and call `plugin()` inside `panel()`.

```php
use JoDeveloper\FilamentVoiceInput\VoiceInputPlugin;

$panel->plugin(VoiceInputPlugin::make());
```

### 3. Enable a field

Use `->voiceInput()` on a text field. The optional `->voiceLanguages()` picker lets users choose a language before each recording.

```php
use Filament\Forms\Components\Textarea;

Textarea::make('notes')
    ->voiceInput()
    ->voiceLanguages(['ar', 'en', 'ar-Gulf', 'ar-SD']);
```

General Arabic (the default), Gulf Arabic and Sudanese Arabic share one model. English uses a second model. The [language settings](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/languages.md) are independent of the Laravel interface locale.

## Dictate inline

Tap the microphone and start speaking. The waveform below the text follows
your voice. After **Stop** or **Done**, the completed transcript is inserted or
shown for review.

- **Text input** — tap the red **Stop** button to finish.
- **Textarea** — pause, resume or tap **Done** in the footer.

Ordinary text is inserted after recognition finishes. **Cancel** discards the
draft and **Undo** restores the previous value after insertion. Numbers and
protected replacements get an inline review. Use `->voiceReviewBeforeInsert()`
to review every entry in a field.

Automatic activation skips email fields. You can explicitly enable an eligible
email field with `->voiceInput()`. Passwords, tokens, secrets, one-time codes,
API keys and fields that are disabled, hidden or read-only stay excluded.

<p align="center">
  <img src="https://raw.githubusercontent.com/JoDeveloper/filament-voice-input/main/docs/screenshots/dictation-en.png" width="592" alt="English text input with recording controls, Stop, a waveform, a timer and Cancel">
</p>

To dictate **offline**, load each language once while online and keep the page open. An offline draft stays local until you reconnect, so the Livewire-bound field is unchanged until you explicitly insert it.

## Installation and deployment

### Install Arabic only

```sh
composer require 'jodeveloper/filament-voice-input:^0.3.1'
php artisan voice-input:install --language=ar --no-interaction
php artisan voice-input:verify ar
php artisan voice-input:doctor --language=ar
```

Use `->voiceInput()` without a language picker. Arabic is the default.

### Upgrade from v0.3.0

The models are unchanged. Update the application dependency and keep the
updated `composer.json` and `composer.lock` together.

```sh
composer require 'jodeveloper/filament-voice-input:^0.3.1'
```

On a host **with the existing models in place**, refresh the browser files.
**`--no-model` skips all model downloads and installation.** It requires
previously installed or restored models for dictation to work.

```sh
php artisan voice-input:install --no-model --force --no-interaction
php artisan voice-input:verify ar
php artisan voice-input:doctor --language=ar
```

For both languages use `php artisan voice-input:verify --all` and
`php artisan voice-input:doctor --all`. Keep any existing configuration.

### Production and offline installation

The package writes a self-ignoring `.gitignore` in
`public/vendor/filament-voice-input`. Generated assets and models stay out of
Git across branch switches. Leave the application's root `.gitignore` unchanged.

For a new release directory, keep a [verified copy of the model files](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/installation.md#preserve-models-across-deployments)
outside the release. Place `ar.tzf.gz`, `en-ru-uk.tzf.gz` and
`silero_vad.onnx.gz` together in `/srv/tinyasr-assets`. Use ordinary directories
for the public files. On a connected build host install the locked dependencies.

```sh
composer install --no-dev --prefer-dist --optimize-autoloader --no-interaction
```

Deploy the application including `vendor/` to the target. Run these commands
before switching traffic. They also work offline. For Arabic only, omit
`--language=en` and use the Arabic checks above.

```sh
php artisan voice-input:install --language=ar --language=en \
  --model-path=/srv/tinyasr-assets --force --no-interaction
php artisan voice-input:verify --all
php artisan voice-input:doctor --all
```

### Recover missing or damaged models

If runtime files are missing, refresh them with the upgrade command above.
On a connected server, check the installed models and replace the affected
bundle. Substitute `en` for `ar` to repair English. Offline, repeat the
`--model-path` installation.

```sh
php artisan voice-input:models
php artisan voice-input:download ar --retries=3 --force
php artisan voice-input:verify ar
php artisan voice-input:doctor --language=ar
```

See the [installation guide](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/installation.md) for staging, server checks and browser cache recovery.

## Guides

- [Field options and permissions](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/filament.md)
- [Arabic dialects and number review](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/arabic.md)
- [Offline caching](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/offline.md) and [privacy](https://github.com/JoDeveloper/filament-voice-input/blob/main/PRIVACY.md)
- [Troubleshooting](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/troubleshooting.md)

## License

[GPL-3.0-or-later](https://github.com/JoDeveloper/filament-voice-input/blob/main/LICENSE) · [Third-party notices](https://github.com/JoDeveloper/filament-voice-input/blob/main/THIRD_PARTY_NOTICES.md) · [TinyASR source and build instructions](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/wasm.md)
