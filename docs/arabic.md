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

The dictionary skips entries containing digits in a key or value. Each match is replaced once without cascading substitutions. The dictionary is applied locally, with longer phrases first and Unicode letter/number boundaries. It is post-processing, so it does not change TinyASR's acoustic model. Review the result before insertion when domain terminology is important.

## Spoken punctuation

Spoken punctuation is disabled by default. Enable `commands` only for a field where this behavior is expected. Supported commands are `فاصلة`, `نقطة`, `علامة استفهام`, `علامة تعجب`, `نقطتين`, `سطر جديد`, `فقرة جديدة`, `فتح قوس` and `إغلاق قوس`. The package defaults to the prefix `أمر`, so say `أمر فاصلة`. Configure `transcription.command_prefix` to change it. Processing remains in the browser.

`autoPunctuation` also completes an unpunctuated multi-word phrase that ends in an Arabic word with a period. It does not infer punctuation from pauses. URL, time and decimal-like colon syntax is retained.

## Field safety

`adapt(element)` snapshots the field value and cursor selection when recording starts. It accepts a text input, textarea or a plain `contenteditable="plaintext-only"` element. Passwords, hidden fields, payment and OTP controls, secret/token/key names, disabled and read-only fields are excluded. Rich editors are rejected because replacing their HTML or JSON state with plain text would be unsafe.

Insertion supports `cursor`, `replaceSelection`, `replace`, `append`, `prepend` and `newLine`. The adapter dispatches bubbling `input` and `change` events for standard Alpine and Livewire field listeners. It does not initiate a request. If the field changed while recognition was running, insertion fails with `changed` and leaves the current value untouched. The undo callback only restores the exact value it inserted, so a subsequent user edit cannot be erased.

The browser's numeric selection offsets are used for RTL fields. The original `selectionDirection` is restored by undo. A `maxlength` limit is enforced before mutation and returns `tooLong` without truncation.

## Public error keys

UI code can map these stable keys to translated messages:

`invalidField`, `sensitive`, `noSpeech`, `changed`, `tooLong`.
