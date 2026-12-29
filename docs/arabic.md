# Arabic processing and field safety

TinyASR emits plain UTF-8 text. The package applies a deliberately conservative local processor before text insertion. NFC normalization and whitespace cleanup are enabled by default. The default processor keeps diacritics and digit forms. The recognizer itself can make mistakes in names, dates and identifiers. No cloud language service, remote punctuation service or transcript logging is used.

```ts
import { ArabicTextProcessor } from './resources/js/arabic/ArabicTextProcessor'

const text = ArabicTextProcessor.process(rawTranscript, {
    arabicNormalization: true,
    normalizeNumbers: true,
    numberStyle: 'western',
    commands: false,
    dictionary: {
        'نخله': 'نخلة',
        'NCPD': 'المركز الوطني للنخيل والتمور',
    },
})
```

`numberStyle` is opt-in and accepts `western`, `arabic` (٠١٢٣٤٥٦٧٨٩) or `persian` (۰۱۲۳۴۵۶۷۸۹). It changes the glyphs of standalone numeric runs while preserving their value. URLs, email addresses, mixed-script identifiers, dates, times, decimals and money amounts remain byte-for-byte unchanged. The default is `normalizeNumbers: false`, so recognized digits are kept exactly as returned by TinyASR.

The dictionary skips entries containing digits in a key or value. Each match is replaced once without cascading substitutions. Longer phrases are considered first and Unicode letter/number boundaries are enforced. Arabic keys are matched contextually, so an unvocalized entry such as `نخله` also matches `نَخْلَهُ`; harakat from the recognized text are carried onto the configured correction. Dictionary replacement remains an explicit application choice and never infers numeric values or silently rewrites an amount or identifier.

Processing is local post-processing and does not change TinyASR's acoustic model. Review the result before insertion when domain terminology is important.

## Spoken punctuation

Spoken punctuation is disabled by default. Enable `commands` only for a field where this behavior is expected. Supported commands are `فاصلة`, `نقطة`, `علامة استفهام`, `علامة تعجب`, `نقطتين`, `سطر جديد`, `فقرة جديدة`, `فتح قوس` and `إغلاق قوس`. The package defaults to the prefix `أمر`, so say `أمر فاصلة`. Configure `transcription.command_prefix` to change it. Processing remains in the browser.

`autoPunctuation` also completes an unpunctuated multi-word phrase that ends in an Arabic word with a period. It does not infer punctuation from pauses. Arabic punctuation is tightened before punctuation and gets one readable following space in prose. URL, email, time, date and decimal syntax is retained exactly.

## Field safety

`adapt(element)` snapshots the field value and cursor selection when recording starts. It accepts a text input, textarea or a plain `contenteditable="plaintext-only"` element. Passwords, hidden fields, payment and OTP controls, secret/token/key names, disabled and read-only fields are excluded. Rich editors are rejected because replacing their HTML or JSON state with plain text would be unsafe.

Insertion supports `cursor`, `replaceSelection`, `replace`, `append`, `prepend` and `newLine`. The adapter dispatches bubbling `input` and `change` events for standard Alpine and Livewire field listeners. It does not initiate a request. If the field changed while recognition was running, insertion fails with `changed` and leaves the current value untouched. The undo callback only restores the exact value it inserted, so a subsequent user edit cannot be erased.

The browser's numeric selection offsets are used for RTL fields. The original `selectionDirection` is restored by undo. A `maxlength` limit is enforced before mutation and returns `tooLong` without truncation.

## Public error keys

UI code can map these stable keys to translated messages:

`invalidField`, `sensitive`, `noSpeech`, `changed`, `tooLong`.

## Numeric review

The browser checks both original and processed text. Digits, common number words, strong identifier cues and certain amount phrases require review even in automatic mode. A cue such as `رقم الهوية` can trigger review when the ID dropped out. A missed cue or an omitted value is still possible.

For a clearly labelled identifier, a second pass may decode a short portion of recent audio without the preceding words. It considers only 3–12 digits in one numeral system (Western, Arabic-Indic or Persian), adequate word timing, and a sentence boundary or a limited set of following prepositions. Both readings must use the same numeral system. The alternative must add exactly one internal digit supported by the audio. It tries at most two windows per recording. A mismatch opens review with the proposed text, the first reading, and a Restore control. An extra pass costs time when triggered. This is no substitute for confirming an ID.

Review can show an explicit conversion such as `150 ألف` to `150000`. The parser handles common cardinal and dual forms, plus individually spoken digits following a serial cue such as `رقم الطلب`. A number button updates the editable review only, in the configured digit style. Insertion remains a separate action. Dates, mixed identifiers, decimals and URLs are excluded from conversion. Ambiguous language still needs human review.

These examples show how the review control handles Arabic number phrases. Corrections typed during review can also bring up suggestions. The user still decides whether to insert.

| Input | Review behavior |
| --- | --- |
| `ثلاثة عشر ألف` | Offers `13000` |
| `ثلاث مئة وخمسة وعشرون` | Offers `325` for the number only |
| `رقم الحوالة صفر صفر اثنين ثمانية` | Offers `0028` with the leading zeros |
| `بين 6 و9` | Recognizes two separate values without joining them or removing the conjunction |
| `ثلثين` | Requests review without suggesting a numeric conversion |

## Language support

Arabic is the default language. Arabic and English are the only choices in the
package. Arabic locale variants fall back to the Arabic model. The shipped
model weights are unchanged. Number review and text normalization run locally
in the browser.

```php
use Filament\Forms\Components\Textarea;

Textarea::make('field_report')
    ->voiceInput()
    ->voiceLanguages(['ar', 'en'])
    ->voiceReviewBeforeInsert();
```

See [language selection](languages.md) for installation and configuration.

![Arabic review comparing two acoustic readings](screenshots/identifier-review.png)
