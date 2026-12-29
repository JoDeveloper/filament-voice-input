# Fill multiple fields by voice

[Quick start](../README.md#quick-start) · [Run the demo locally](../examples/demo/README.md) · [العربية](voice-to-form.ar.md)

`VoiceToForm` is available on `main` and uses the same `VoiceInputPlugin` as ordinary dictation. The published `v0.3.1` release does not include this component.

## Try a product entry

Say or paste this sentence into the draft, then choose **Review fields**.

> Add a product named iPhone 15 priced at 3,500 riyals, quantity twenty, notes new phone

| Product name | Price | Quantity | Notes |
| --- | --- | --- | --- |
| iPhone 15 | 3500 | 20 | new phone |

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
                    ->aliases(en: ['price', 'priced at'], ar: ['السعر', 'بسعر'])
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
2. Choose the values to update and click **Apply selected**. Existing values start unchecked. If the form changed after the preview, review it again before applying.
3. Save the form separately. Keep your usual server-side validation and authorization checks.
