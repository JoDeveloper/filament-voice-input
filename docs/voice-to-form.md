# Fill multiple fields by voice

[Quick start](../README.md#quick-start) · [Run the demo locally](../examples/demo/README.md) · [العربية](voice-to-form.ar.md)

[Try Voice to Form live](https://filament-voice-input-demo.jodeveloper8.workers.dev/) · [Try single-field bilingual dictation](https://filament-voice-input-demo.jodeveloper8.workers.dev/#dictation)

Choose **Start recording** and say “Rose, twelve, three”. Press **Done**.
Check that the product name is Rose, the price is 12 and the quantity is 3
before saving.

`VoiceToForm` uses the same `VoiceInputPlugin` as ordinary dictation. When the
Arabic and English bundles are installed, it starts both recognizers
automatically. Users do not need a language picker. Both models and TinyLID
run in the browser. The live preview combines Arabic and English as speech is
recognized, with a brief delay. Words may be revised as more audio arrives.
When recording ends, Voice to Form aligns field names from both readings and
checks short text values before preparing the draft.

**While you speak**, matching empty fields show a preview. It can change as
the recognizer hears more words. These previews stay in the browser. Cancel
removes them and keeps your edits.

**When you stop**, Voice to Form applies valid values to untouched empty
fields, including price and quantity. This triggers the usual Filament and
Livewire events. Saving the form is a separate step.

**When review is needed**

- Existing values and fields you edited or cleared stay as you left them.
  Select a replacement explicitly to overwrite one.
- Correct any ambiguous or invalid values before applying them.
- Typed or pasted instructions, examples and recordings added to an earlier
  draft always use review. The same applies when you are offline, the
  recording reaches its time limit or number readings conflict.

## Try a product entry

Speak this sentence and watch the recognized values preview as you continue.
Choose **Done** or stop recording to apply safe values to the form. The form
still requires its own Save action.

> iPhone 15 Pro, three thousand five hundred, one

| Product name | Price | Quantity | Notes |
| --- | --- | --- | --- |
| iPhone 15 Pro | 3500 | 1 | |

Say the name, price and quantity in that order. Field labels and currency
are optional. Configure one text field called `name` or `product_name`,
a decimal `price` and an integer `quantity`. Their visual order can vary.

If two numbers could sound like one, leave a short pause between them.
For example, “twenty three” can mean 23. Say “twenty, three” with a pause
or “price twenty, quantity three” to make the distinction clear. If the
numbers remain unclear, edit the transcript and choose **Review fields**.

## Arabic and English in one recording

Try “ورد، عشرين، ثلاثة” or “Blue Rose، عشرين، ثلاثة”. Both give a price of
20 and a quantity of 3. You can speak naturally around the English name.

Use spoken labels to fill just one field, change the order, add notes or
fill a different form. Try “أضف منتج اسمه iPhone 15 Pro بسعر ٣٥٠٠ والكمية ١”.
When using labels, speak each number in the language of its label.

The second pass checks up to 12 sections of up to 12 seconds each. Check
names and numbers before saving, especially after fast speech.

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
2. If suggestions remain, choose the changes you want and click **Apply selected**. You can also edit the fields directly.
3. Save the form separately. Keep your usual server-side validation and authorization checks.
