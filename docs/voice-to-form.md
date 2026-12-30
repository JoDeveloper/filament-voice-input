# Fill multiple fields by voice

[Quick start](../README.md#quick-start) · [Run the demo locally](../examples/demo/README.md) · [العربية](voice-to-form.ar.md)

[Try Voice to Form live](https://filament-voice-input-demo.jodeveloper8.workers.dev/) · [Try single-field bilingual dictation](https://filament-voice-input-demo.jodeveloper8.workers.dev/#dictation)

`VoiceToForm` uses the same `VoiceInputPlugin` as ordinary dictation. When the
Arabic and English bundles are installed, it starts both recognizers
automatically. Users do not need a language picker. Both models and TinyLID
run in the browser. The live preview combines Arabic and English as speech is
recognized, with a brief delay. Words may be revised as more audio arrives.
When recording ends, Voice to Form aligns field names from both readings and
checks short text values before preparing the draft.

Recognized values appear in the matching empty fields while
the microphone is on. Arabic and English can appear together, including an
English product name within an Arabic sentence. A value can change as more
speech arrives. These previews are suggestions and do not send input or
change events to Livewire. Stop the recording and review the completed
suggestions before applying them. **Apply selected** updates approved fields
through their normal Filament and Livewire events. Existing values require an
explicit selection before replacement. Cancelling clears unchanged voice
previews and keeps values the user edited. Deselecting a suggestion removes its preview.
Typing in a field stops further voice updates to it for this recording. Manual
edits follow the form’s usual Livewire settings.

## Try a product entry

Speak this sentence and watch the recognized values preview as you continue.
After stopping, check the suggestions and choose **Apply selected**.

> Add a product named iPhone 15 Pro priced at 3,500, quantity one

| Product name | Price | Quantity | Notes |
| --- | --- | --- | --- |
| iPhone 15 Pro | 3500 | 1 | |

You can say the price and quantity without a currency. For example, “price twenty, quantity three” fills **20** and **3**. The field labels keep the numbers separate.

## Arabic and English in one recording

The live preview combines Arabic and English as you speak, with a brief recognition delay. Say the field name and its value naturally in one recording. For example, say “أضف Apple Watch بسعر عشرين والكمية ثلاثة” without pausing around the English name. Matching empty fields preview their recognized values before you stop. The preview may be revised as more audio arrives. After stopping, check the completed suggestions and choose **Apply selected**. A selected value updates the matching field through Filament and Livewire. Existing values remain protected unless you select them for replacement.

- Keep each number in the same language as its field name. Price and quantity use that language’s reading.
- The second pass checks up to 12 short sections per recording. Each section can last up to 12 seconds.
- Review names and numbers before applying them. Recognition can vary with the recording, especially for proper names and fast speech.

Try either “الاسم Blue Rose السعر عشرون والكمية ثلاثة” or “أضف منتج اسمه iPhone 15 Pro بسعر ٣٥٠٠ والكمية ١”. Currency words are optional when the price and quantity labels identify their values.

## Configure the form

Put the imports at the top of your file. Place `VoiceToForm` and its target fields in the same schema. Each `aliases()` call defines the phrases that introduce a value.

```php
use Filament\Forms\Components\TextInput;
use Filament\Forms\Components\Textarea;
use Filament\Schemas\Schema;
use JoDeveloper\FilamentVoiceInput\VoiceField;
use JoDeveloper\FilamentVoiceInput\VoiceToForm;

public function form(Schema $schema): Schema
{
    return $schema
        ->statePath('data')
        ->components([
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
                VoiceField::text('notes')->aliases(en: ['notes'], ar: ['ملاحظات']),
            ]),
            TextInput::make('name')->required(),
            TextInput::make('price')->numeric()->minValue(0)->step(0.01),
            TextInput::make('quantity')->numeric()->integer()->minValue(1),
            Textarea::make('notes')->rows(3),
        ]);
}
```

## Review and save

1. Check names and amounts. Only declared, visible, editable text and numeric fields qualify. The component skips sensitive fields, opted-out fields and ambiguous matches.
2. After stopping, choose the values to update and click **Apply selected**. Existing values start unchecked. If the form changed after the preview, review it again before applying.
3. Save the form separately. Keep your usual server-side validation and authorization checks.
