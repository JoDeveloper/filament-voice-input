# Filament integration

`filament-voice-input` integrates with Filament's public form field APIs. The
package registers macros on `Filament\Forms\Components\TextInput` and
`Filament\Forms\Components\Textarea`. The package adds a JSON configuration
attribute to Filament's supported input wrapper, and the browser mounts the
microphone control there. Existing suffix actions, input attributes, labels,
validation rules, and Livewire bindings are retained.

## Register the plugin

```php
use Filament\Panel;
use JoDeveloper\FilamentVoiceInput\VoiceInputPlugin;

public function panel(Panel $panel): Panel
{
    return $panel->plugins([
        VoiceInputPlugin::make()
            ->language('ar')
            ->offline(),
    ]);
}
```

The panel plugin uses `PanelsRenderHook::HEAD_END` for the package stylesheet, configuration and deferred browser script. It does not enable a microphone on every field. Automatic
activation is opt-in through the plugin settings and should be limited to
eligible textual fields.

For [Arabic and English dictation](languages.md), add `->languages(['ar', 'en'])` to the panel plugin and install both model bundles. Built-in TinyASR listens for both languages together without a picker, in single fields and Voice to Form. `->language('en')` sets the preferred language for tie breaking. A field can override the panel settings with `->voiceLanguage('en')` and `->voiceLanguages(['en', 'ar'])`.

## Field-level usage

```php
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;

Textarea::make('notes')
    ->label('الملاحظات')
    ->voiceInput()
    ->voiceLanguage('ar')
    ->voiceOffline()
    ->voiceMaxDuration(180);

TextInput::make('title')
    ->label('عنوان المهمة')
    ->voiceInput()
    ->voiceInsertMode('cursor');
```

The condition may be a closure. It is evaluated by Filament at render time,
which keeps authorization checks current during Livewire updates.

```php
Textarea::make('comments')
    ->voiceInput(fn (): bool => auth()->user()?->can('useVoiceInput') ?? false);
```

The dedicated components enable the control by default:

```php
use JoDeveloper\FilamentVoiceInput\Forms\Components\VoiceTextarea;
use JoDeveloper\FilamentVoiceInput\Forms\Components\VoiceTextInput;

VoiceTextarea::make('description')->rows(6)->voiceLanguage('ar');
VoiceTextInput::make('title')->voiceLanguage('ar');
```

## Available field methods

The following methods are available on `TextInput`, `Textarea`,
`VoiceTextInput`, and `VoiceTextarea` after the service provider has loaded.

`voiceInput(bool|Closure $condition = true)` enables the microphone control.
`voiceLanguage(string|Closure $language)` selects the model language.
`voiceLanguages(array $languages)` advertises accepted language identifiers.
`voiceOffline(bool $enabled = true)` enables verified browser caching. Disabling this option still uses local inference.
`voiceAutoPunctuation(bool $enabled = true)` enables local punctuation rules.
`voiceArabicNormalization(bool $enabled = true)` enables conservative Arabic
whitespace and punctuation normalization.
`voiceNormalizeNumbers(bool $enabled = true)` enables Arabic digit normalization. English number words stay in the transcript for review.
`voiceInsertMode(string $mode)` accepts `cursor`, `append`, `prepend`,
`replace`, `replaceSelection`, or `newLine`.
`voiceMaxDuration(int $seconds)` sets a positive recording limit.
`voiceAutoStopSilence(int $seconds)` enables silence timeout. Use `0` to turn
off automatic silence stopping.
`voiceShowTimer(bool $enabled = true)` controls the recording timer.
`voiceShowWaveform(bool $enabled = true)` controls the amplitude waveform.
`voiceReviewBeforeInsert(bool $enabled = true)` keeps the editable transcript
inline after Stop so the user can check it before insertion. Ordinary dictation
is inserted inline by default, with an Undo action in the toast. Enable this
option for names, official records, or fields that need a deliberate check.
Numbers, protected replacements and recordings that reach the duration limit
still require review in the form. An offline draft can be edited and copied
until the browser reconnects. No draft is inserted on reconnect.
Typing into the original field while recording cancels the draft and keeps the
manual edit.
`voiceConfirmBeforeReplace(bool $enabled = true)` protects existing text.
`voiceIcon(string $icon)` accepts a registered Filament icon alias.
`voiceColor(string $color)` uses a Filament color name.
`voiceTooltip(string $tooltip)` sets the accessible tooltip.
`voiceSensitive(bool $sensitive = true)` marks a field as excluded.
`voiceDisabled(bool|Closure $condition = true)` hides the control while the
condition is true.
`voiceDictionary(array $dictionary)` sets local phrase replacements.
`voiceCommands(bool $enabled = true)` enables explicitly supported spoken
punctuation commands.
`voiceShortcut(string $shortcut)` sets a keyboard shortcut handled by the
browser control.
`voiceDebug(bool $enabled = true)` exposes error codes to the developer console
without logging transcript text or audio.

## Safety behavior

Automatic activation checks the final field configuration at render time.
It skips email inputs, including `->email()`, `->type('email')` and email
autocomplete. Use `->voiceInput()` or `VoiceTextInput` to explicitly enable
an eligible email field. Use `->voiceInput(false)` to opt a field out.

The control is suppressed for hidden, disabled, and read-only fields. It is
also suppressed for password fields and names or state paths containing common secret
identifiers such as `password`, `token`, `secret`, `api_key`, `otp`, `cvv`, and
`card_number`. These checks run when the field is rendered. Normal text entry
continues to work when voice input is unavailable.

The browser receives a plain JSON `data-voice-input` attribute. The attribute
contains field state path, configured options, and the rendered Filament icon.
Recognized text is inserted through the normal DOM and Livewire binding. Raw
audio remains in the browser and is never sent to the server by this package.

## Filament compatibility

Package tests cover Filament 4 and 5. The browser demo uses Filament 5. The field hook uses `extraAttributes(..., merge: true)`. If you replace extra attributes after enabling the microphone, also pass `merge: true` to preserve existing attributes. Filament 3 is not claimed as a tested combination.
RichEditor and MarkdownEditor are not modified by these macros because their
HTML and JSON editor state require dedicated adapters.
