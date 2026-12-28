# English and Arabic dictation

These settings apply to the stable [v0.3.0 release](installation.md#stable-v030).
The default install and existing fields stay in Arabic. Each recording has one
language. There is no language detection, translation or mid-recording switch.

## Choose a default and available languages

For an English panel with a choice of languages, install both bundles and register the plugin in your panel provider.

```php
use JoDeveloper\FilamentVoiceInput\VoiceInputPlugin;

$panel->plugin(
    VoiceInputPlugin::make()
        ->language('en')
        ->languages(['en', 'ar', 'ar-Gulf', 'ar-SD'])
        ->offline()
        ->reviewBeforeInsert()
);
```

For an English-only panel use `->language('en')` with the default single-language configuration. Use the field methods to override panel settings. Set both the default and choices when restricting a field on a multilingual panel.

```php
use Filament\Forms\Components\Textarea;

Textarea::make('summary')
    ->voiceInput()
    ->voiceLanguage('en')
    ->voiceLanguages(['en'])
    ->voiceDictionary(['colour' => 'color'])
    ->voiceCommands()
    ->voiceReviewBeforeInsert();
```

Multiple choices open a picker, with the default first. The Laravel locale controls button labels and the direction of the inline controls. The transcript uses its own language tag and automatic text direction. An Arabic panel can collect English text and vice versa.

| Speech setting | Decoder | Compressed model |
| --- | --- | --- |
| `en`, `en-US`, `en_GB` and other English regional tags | `en` | `en-ru-uk.tzf.gz`, 31.85 MiB |
| `ar` and [Arabic dialects](arabic.md), including Gulf and Sudanese | Arabic profile for the requested locale | `ar.tzf.gz`, 29.84 MiB |

The English bundle exposes only `en` in this package. Regional English tags use the same decoder. Each bundle also uses Silero VAD (1.85 MiB) and the verified runtime. The [registry](../resources/models.json) pins the model files. Weights are excluded from the source ZIP.

## Install and cache

```sh
php artisan voice-input:install --language=ar --language=en
php artisan voice-input:verify --all
php artisan voice-input:doctor --all
```

To add English to an existing installation, run `php artisan voice-input:download en` and `php artisan voice-input:verify en`. For an English-only deployment, install with `--language=en`. Set `language` to `en` and `languages` to `['en']` in `config/filament-voice-input.php` to make English the default for unattended Artisan commands. Panel defaults apply when the panel is running. Pass explicit selectors to commands when panels use different languages.

Use the diagnostics selector to download, verify or remove each browser cache independently. Before going offline, load the updated runtime and each language you want while online. Keep the page open. Reconnect before inserting into a Livewire field. [Offline behavior](offline.md) covers eviction, upgrades and preloading.

## Transcript review

- English supports local dictionary replacements and opt-in punctuation commands such as “command comma”, “command period”, “command question mark” and “command new line”. The default Arabic prefix `أمر` also works. Setting a custom `transcription.command_prefix` overrides these prefixes.
- English number words, digits and cues such as “account number” trigger manual review even with automatic insertion enabled. English leaves number wording intact. Check amounts, identifiers and dates before inserting.
- [Arabic normalization, spoken-number suggestions and identifier checks](arabic.md) apply only to Arabic. Gulf and Sudanese profiles share the original Arabic model and cache.
- The [recorded fixtures](../tests/Fixtures/audio/NOTICE.md) test the integration. Evaluate accuracy with representative speakers, vocabulary and devices before deployment.
