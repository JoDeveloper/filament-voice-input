# English and Arabic dictation

See [installation and upgrades](installation.md) to prepare the models.
Fields default to Arabic. With built-in TinyASR, enabling and installing both
Arabic and English lets one field recognize both in the same recording, with
no language picker. [Voice to Form](voice-to-form.md) also listens for both.
Try “جرب Zoom ثم Teams من فضلك” or “أريد شراء iPhone 15 Pro باللون الأسود” in the [single-field demo](https://filament-voice-input-demo.jodeveloper8.workers.dev/#dictation).
The live preview combines Arabic and English while you speak, with a brief
recognition delay. Words may be revised as more audio arrives, and the final
text can be corrected when recording ends. Say the whole sentence naturally in
one recording, including short English product names. Review names and numbers
before using the transcript.

## Choose a default and available languages

To enable bilingual recognition across a panel, install both bundles and register the plugin in your panel provider.

```php
use JoDeveloper\FilamentVoiceInput\VoiceInputPlugin;

$panel->plugin(
    VoiceInputPlugin::make()
        ->language('en')
        ->languages(['ar', 'en'])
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

By default, recording starts in Arabic without a picker. To enable both
languages across your app, set these options in `config/filament-voice-input.php`.

```php
'language' => 'ar',
'languages' => ['ar', 'en'],
```

When the built-in TinyASR has exactly `ar` and `en` enabled, it listens for
both automatically without a picker. This applies whether the settings come
from the panel plugin or a field, and both model bundles must be installed.
If only one of the two models is available, recognition uses that model and
cannot recognize the missing language; if neither is available, recording
cannot start. Other multi-language choices can still show a picker, with the
default first. The Laravel locale controls button labels and the direction of
the inline controls. Transcript direction follows the recognized text.

In bilingual mode, the current recording is held in a transient in-memory
buffer for the final pass, up to the configured maximum recording duration.
The buffer is cleared after recognition. The Laravel locale does not constrain
the spoken language.

| Language | Setting | Compressed model |
| --- | --- | --- |
| Arabic | `ar` | `ar.tzf.gz`, 29.84 MiB |
| English | `en` | `en-ru-uk.tzf.gz`, 31.85 MiB |

Existing regional settings resolve to their base language. A picker shows
each language once when one is used. Each bundle also uses Silero VAD
(1.85 MiB) and the verified runtime. The English bundle includes TinyLID
(3.70 MiB) to identify the language of short field values. The [registry](../resources/models.json) pins the model files. Weights are excluded from the source ZIP.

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
- [Arabic normalization, spoken-number suggestions and identifier checks](arabic.md) apply to Arabic. Arabic locale variants use the same model and cache.
- The [recorded fixtures](../tests/Fixtures/audio/NOTICE.md) test the integration. Evaluate accuracy with representative speakers, vocabulary and devices before deployment.
