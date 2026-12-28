# Filament Voice Input Pro

Fill several fields from one English or Arabic recording. You can also paste or type a command. Recognition uses the [free Filament Voice Input package](https://github.com/JoDeveloper/filament-voice-input) and TinyASR in the browser. Pro adds live transcription, field matching, number parsing and a review step. It never submits the form.

[العربية](README.ar.md) · [Example form](examples/demo/app/Filament/Pages/VoiceToFormDemo.php)

## Try the local demo

Use PHP 8.4, Composer 2 and SQLite for the bundled Laravel 13 / Filament 5 demo. The demo has no login and stores no product records. Serve it on loopback only.

```sh
cd examples/demo
composer install
php artisan package:discover
php artisan filament:assets
php artisan voice-input:install --language=ar --language=en --no-interaction
php artisan voice-input:verify --all
php artisan serve --host=127.0.0.1 --port=8138
```

Open [English](http://127.0.0.1:8138/voice-to-form) or [العربية](http://127.0.0.1:8138/voice-to-form?lang=ar). Select **Try example** to preview a command without a microphone. For speech, tap the microphone, choose the spoken language and start. Stop when finished. If prompted, verify the transcript and insert it into the draft.

- **English** — Add a product named iPhone 15 priced at 3,500 riyals, quantity twenty, notes new phone
- **العربية** — أضف منتج اسمه آيفون 15 بسعر ٣٥٠٠ ريال والكمية ٢٠ وملاحظات هاتف جديد

Choose the proposed changes and press **Apply selected**. Existing values start unchecked. Edit the draft to correct a mistake and review again. You can still change individual fields before **Save demo values**. The demo only displays the submitted values.

## Install into a Filament app

The package requires PHP 8.3+, Filament 4 or 5, and `jodeveloper/filament-voice-input` ^0.3.1. With this package next to your application, run these commands from your Laravel directory. Change the path if needed.

```sh
composer config repositories.voice-pro path ../filament-voice-input-pro
composer require 'jodeveloper/filament-voice-input-pro:dev-main'
php artisan filament:assets
php artisan voice-input:install --language=ar --language=en --no-interaction
php artisan voice-input:verify --all
```

Register both plugins on the panel. Keep the existing free plugin if it is already registered.

```php
use JoDeveloper\FilamentVoiceInput\VoiceInputPlugin;
use JoDeveloper\FilamentVoiceInputPro\VoiceInputProPlugin;

$panel->plugins([
    VoiceInputPlugin::make()->languages(['en', 'ar']),
    VoiceInputProPlugin::make(),
]);
```

## Live transcription

Registering Pro enables live transcription for voice-enabled inputs, textareas and the voice-to-form draft on that panel. While you speak, the words are a temporary preview. Stopping the microphone finalizes the transcript. Cancelling discards it. The preview never updates the form or sends words to Livewire.

The updated free package shows the completed text after recording. The previously published v0.3.1 includes its original live preview. After upgrading the free package or switching editions, run these commands to refresh the browser assets.

```sh
php artisan voice-input:install --no-model --force --no-interaction
php artisan filament:assets
```

Pro is distributed as a separate package. Access to the package is managed by the distributor. The plugin makes no licensing or billing requests.

## Voice to form

Place the component alongside the target fields or above their groups in the same schema. Use the field's state name and provide the phrases people say in each language. Choose specific aliases to reduce false matches. The field label also counts as an alias.

```php
use Filament\Forms\Components\TextInput;
use JoDeveloper\FilamentVoiceInputPro\VoiceField;
use JoDeveloper\FilamentVoiceInputPro\VoiceToForm;

$schema->components([
    VoiceToForm::make()->fields([
        VoiceField::text('name')->aliases(
            en: ['name', 'product name', 'named'],
            ar: ['الاسم', 'اسم المنتج', 'اسمه'],
        ),
        VoiceField::decimal('price')
            ->aliases(en: ['price', 'priced at'], ar: ['السعر', 'سعر', 'بسعر'])
            ->units(['riyal', 'riyals', 'SAR', 'ريال', 'ريالات']),
        VoiceField::integer('quantity')->aliases(
            en: ['quantity', 'qty'],
            ar: ['الكمية', 'كمية'],
        ),
    ]),
    TextInput::make('name')->required(),
    TextInput::make('price')->numeric()->minValue(0)->step(0.01),
    TextInput::make('quantity')->numeric()->integer()->minValue(1),
]);
```

Use HTTPS or localhost for microphone access. The interface follows the Laravel locale (`ar` or English fallback). Recognition uses one language per recording. Both sets of aliases are recognized in the resulting text.

## Scope and privacy

- Use a field name followed by a value. Recognition is rule-based. It does not infer unspecified fields, look up records, convert currencies or execute commands. Unknown words in a text field can become part of its value. Check names and amounts carefully.
- Text targets are ordinary Filament text inputs and textareas. Integer and decimal targets use numeric inputs. The parser accepts non-negative digits, including Arabic-Indic and Persian digits, and common English and Arabic cardinal numbers. Use a dot or ٫ for decimals. A configured unit suffix is removed. Unsupported or ambiguous numbers are flagged for correction.
- The draft is limited to 2,000 characters. It has no Livewire binding. Pro uses no cloud API or logging. As with other form controls, trusted page scripts can read the draft. The base plugin handles microphone permissions, model caching and offline recognition. Reconnect before applying changes.
- Only explicitly listed, visible and editable fields are eligible. Sensitive fields and ambiguous or repeated matches are excluded. The selection is checked again before application. Standard input and change events may trigger reactive Livewire requests. Keep normal server authorization and validation in place.
- Use distinct IDs and state paths. Selects, dates, repeaters with ambiguous field names and rich editors are outside this first release.

## Development

```sh
composer install
composer test
npm ci
npm run typecheck
npm test
npm run build
php examples/demo/artisan filament:assets
npx playwright install chromium
npm run browser
composer --working-dir=examples/demo test
```

Install the demo first. The browser suite starts its own server on loopback port 8141. Set `VOICE_PRO_PORT` to change it. The checked-in browser bundle is built from `resources/js`. Publish Filament assets after rebuilding it.

To exercise the complete recognition path, supply a synthetic 16 kHz mono WAV with about half a second of leading silence, finish the phrase before 6.8 seconds and add enough silence that the clip lasts at least 10 seconds. Use “Name is blue pen. Price is five. Quantity is twenty.” or “الاسم قلم أزرق. السعر خمسة. الكمية عشرون.” No recordings or model files are included. When the demo uses the updated free package, set `VOICE_PRO_TEST_CORE=1` to also verify final-only dictation outside a Pro panel.

```sh
VOICE_PRO_LANGUAGE=en VOICE_PRO_WAV=/path/to/en.wav npm run browser -- dictation.spec.ts
VOICE_PRO_LANGUAGE=ar VOICE_PRO_WAV=/path/to/ar.wav npm run browser -- dictation.spec.ts
```

## License

[GPL-3.0-or-later](LICENSE). The free plugin provides the recognition engine and model installation. See its [third-party notices](https://github.com/JoDeveloper/filament-voice-input/blob/main/THIRD_PARTY_NOTICES.md) for upstream terms. The demo includes IBM Plex Sans Arabic under the [SIL Open Font License](examples/demo/public/arabic/OFL.txt).
