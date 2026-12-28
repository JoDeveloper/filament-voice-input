# Filament Voice Input

[![Packagist](https://img.shields.io/packagist/v/jodeveloper/filament-voice-input?label=Packagist&color=15803d)](https://packagist.org/packages/jodeveloper/filament-voice-input)
[![Filament 4 and 5](https://img.shields.io/badge/Filament-4.x%20%7C%205.x-f59e0b)](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/compatibility.md)
[![PHP](https://img.shields.io/packagist/php-v/jodeveloper/filament-voice-input?label=PHP&color=6478bb)](https://packagist.org/packages/jodeveloper/filament-voice-input)
[![License](https://img.shields.io/packagist/l/jodeveloper/filament-voice-input?label=License&color=64748b)](https://github.com/JoDeveloper/filament-voice-input/blob/main/LICENSE)

Add **English and Arabic dictation** to Filament `TextInput` and `Textarea` fields. TinyASR turns speech into text in the browser using WebAssembly. Audio stays on the device.

[العربية](https://github.com/JoDeveloper/filament-voice-input/blob/main/README.ar.md) · [Documentation](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/README.md) · [Changelog](https://github.com/JoDeveloper/filament-voice-input/blob/main/CHANGELOG.md)

## Live demo

[**Try inline dictation**](https://filament-voice-input-demo.jodeveloper8.workers.dev/) · [Watch the 12-second recording](https://filament-voice-input-demo.jodeveloper8.workers.dev/#recording) · [v0.3.0 release notes](https://github.com/JoDeveloper/filament-voice-input/releases/tag/v0.3.0)

Speak into either field and watch the waveform as you dictate. Tap **Stop** in the title or **Done** in the notes to insert your text. You can watch the recording without granting microphone access.

## Quick start

Use [Filament 4 or 5 with PHP 8.3+](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/compatibility.md). The microphone requires HTTPS or localhost.

### 1. Install the package and models

```sh
composer require jodeveloper/filament-voice-input
php artisan voice-input:install --language=ar --language=en
php artisan voice-input:verify --all
```

Accept the download prompt. See the [installation guide](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/installation.md) for single-language setups and upgrades.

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

Tap the microphone and start speaking. Words appear in the field as you speak. The waveform below the text follows your voice.

- **Text input** — tap the red **Stop** button to finish.
- **Textarea** — pause, resume or tap **Done** in the footer.

Ordinary text is inserted immediately. **Cancel** discards the draft and **Undo** restores the previous value after insertion. Numbers and protected replacements get an inline review. Use `->voiceReviewBeforeInsert()` to review every entry in a field.

<p align="center">
  <img src="https://raw.githubusercontent.com/JoDeveloper/filament-voice-input/main/docs/screenshots/dictation-en.png" width="592" alt="English text input with live speech, Stop, a waveform, a timer and Cancel">
</p>

To dictate **offline**, load each language once while online and keep the page open. An offline draft stays local until you reconnect, so the Livewire-bound field is unchanged until you explicitly insert it.

## Guides

- [Field options and permissions](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/filament.md)
- [Arabic dialects and number review](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/arabic.md)
- [Offline caching](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/offline.md) and [privacy](https://github.com/JoDeveloper/filament-voice-input/blob/main/PRIVACY.md)
- [Troubleshooting](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/troubleshooting.md)

## License

[GPL-3.0-or-later](https://github.com/JoDeveloper/filament-voice-input/blob/main/LICENSE) · [Third-party notices](https://github.com/JoDeveloper/filament-voice-input/blob/main/THIRD_PARTY_NOTICES.md) · [TinyASR source and build instructions](https://github.com/JoDeveloper/filament-voice-input/blob/main/docs/wasm.md)
