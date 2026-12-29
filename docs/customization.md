# Configuration and extension API

Use `php artisan vendor:publish --tag=voice-input-config` to copy both configuration files. Run `php artisan vendor:publish --tag=voice-input-translations` for local language overrides. The reference defaults are in [the PHP config](../config/filament-voice-input.php).

## Activation and precedence

```php
use JoDeveloper\FilamentVoiceInput\VoiceInputPlugin;
use Filament\Forms\Components\Textarea;

$panel->plugin(VoiceInputPlugin::make()
    ->enableForAllTextareas()
    ->enableForAllTextInputs()
    ->excludeFields(['billing', 'data.internal_id'])
    ->language('ar')->offline()->showTimer()->showWaveform()
    ->reviewBeforeInsert()->maxDuration(120)
    ->visible(fn (): bool => auth()->user()?->can('useVoiceInput') ?? false));

$components = VoiceInputPlugin::forResource(['max_duration' => 90], fn () => [
    Textarea::make('memo')->voiceInput()->voiceMaxDuration(60),
    Textarea::make('summary')->voiceInput(),
    Textarea::make('restricted')->voiceSensitive(),
    Textarea::make('manual_only')->voiceInput(false),
]);
```

Pass the returned array to your resource schema. Hard exclusions, disabled states and permission checks win. Among eligible fields the field overrides the scoped resource defaults, then panel defaults, published configuration and package defaults. Each panel gets its own plugin instance. Both automatic activation methods default to off. Resource overrides apply to fields created **inside** the callback. They do not automatically enable other fields. The [field API](filament.md) also works on `VoiceTextInput` and `VoiceTextarea`, which have `language()` and `offline()` aliases.

| Setting | Behavior |
| --- | --- |
| `enabled` / `VOICE_INPUT_ENABLED` | Turn off rendered assets and field hooks. Enforce business permissions on the server as usual. |
| `engine` | Defaults to `tinyasr`. Unknown names fail locally. |
| `language`, `languages` | Default `ar`. Built-in TinyASR listens for Arabic and English together without a picker when exactly `ar` and `en` are enabled and both bundles are installed. Other multiple-language choices can show an inline picker. Use only tested identifiers in [the registry](../resources/models.json). English regional tags resolve to `en`. See [English and Arabic settings](languages.md). |
| `offline` | Cache and reuse verified resources. False uses the current session's local engine without persistent voice caching. |
| `assets.base_url` | Absolute path on the application origin. Checksums, same-origin fetches and worker isolation are mandatory. |
| `models.preload` | False. True prepares verified assets for eligible offline fields. With the built-in engine, a positive idle timeout and privacy mode off, it also prepares one worker. Recording and microphone permission wait for an explicit action. |
| `recording.max_duration`, `auto_stop_silence` | Seconds of active recording and optional sustained silence. Defaults are 180 and 0. A zero silence timeout disables automatic stopping. |
| `recording.noise_suppression`, `echo_cancellation`, `auto_gain_control` | Optional microphone constraints, off by default. Device support varies. |
| `transcription.arabic_normalization` | NFC, whitespace and punctuation spacing. Enabled by default. |
| `transcription.auto_punctuation`, `normalize_numbers`, `number_style` | Conservative terminal punctuation and optional digit conversion to `western` or `arabic`. Both conversions default to off. |
| `transcription.commands`, `command_prefix`, `dictionary` | Opt into prefixed punctuation commands and local corrections. Field dictionary entries override matching configured terms. See [Arabic rules](arabic.md) and [English commands](languages.md). |
| `ui.show_timer`, `show_waveform` | Both true. Visualization uses the measured microphone level. |
| `ui.review_before_insert`, `confirm_before_replace` | Review is false by default and replacement confirmation is true. Ordinary dictation is inserted inline when recording stops and can be undone from the toast. Enable review for a field with `voiceReviewBeforeInsert()`. When confirmation is enabled, replacing a selection or a nonempty value requires an explicit Replace action in the inline review. |
| `ui.insert_mode` | `cursor` by default. Also `replaceSelection`, `append`, `prepend`, `newLine` and `replace`. Single-line fields use spaces for newlines. |
| `ui.color`, `icon` | Filament palette key and icon alias. The microphone uses sanitized SVG path geometry with a fallback icon. |
| `privacy_mode`, `idle_timeout` | Destroy the worker on close or after idle seconds (default 300). Zero releases immediately. Clearing the browser model cache is separate. |
| `debug` | False. When enabled, logs local error codes without transcript or audio. |

## Configure language behavior

Laravel merges your top-level settings with the package defaults. To keep Arabic as the default and offer both choices, put this in `config/filament-voice-input.php`.

```php
<?php

return [
    'language' => 'ar',
    'languages' => ['ar', 'en'],
];
```

With built-in TinyASR, `['ar', 'en']` enables both models together and does not show a picker. Install and verify both bundles with `php artisan voice-input:verify --all`. If one bundle is missing, recognition falls back to the available model and cannot recognize the missing language. Other multi-language configurations can use a picker.

## UI and keyboard

The built-in locales are Arabic and English. Other application locales use the Arabic UI. Translations live under `lang/vendor/filament-voice-input/{ar,en}` after publishing. Inline recording and review follow the UI locale, while transcript direction follows the text. Override `--fvi-accent`, `--fvi-radius`, `--fvi-bg` and `--fvi-fg` on `.fvi-mic` and `.fvi-inline` in your panel theme. Keep dark-mode contrast, focus indicators and reduced-motion behavior. The control is a button with an accessible label. Escape cancels an active recording. Tab navigates controls. A shortcut such as `->voiceShortcut('Alt+M')` applies while its field has focus. Use modifiers that do not collide with the browser, assistive technology or panel.

## JavaScript

The deferred bundle exposes `window.FilamentVoiceInput`. Use a deferred host script loaded afterward. For TypeScript, include the package's [global declaration](../types/index.d.ts) in your tsconfig and see [public interfaces](../types/types.d.ts). These extension points run trusted application code. Never put user input into code, HTML, model paths or executable URLs.

```js
const voice = window.FilamentVoiceInput
const search = document.querySelector('#my-search')
if (voice && search) {
    const detach = voice.attach(search, { language: 'ar', reviewBeforeInsert: true })
    // Call detach() before removing or remounting this particular input.
}
```

Use `attach` on a publicly accessible search input, a text control, or an unformatted `contenteditable="plaintext-only"` element. Explicit bindings use browser defaults and optional local overrides. They require host authorization and lifecycle management. Declare sensitive controls using `data-voice-sensitive`. Rich controls require a registered public editor instance. See [Tiptap and CodeMirror](editors.md).

| Extension | Contract |
| --- | --- |
| `engines.set(name, factory)` | Factory receives the verified model manager and returns a `SpeechEngine`. See [TinyAsrEngine](../resources/js/engines/TinyAsrEngine.ts). Restrict custom engines to reviewed local code. |
| `fields.set(name, factory)` | Return a `FieldAdapter` or null. Pass `{adapter: name}` to `attach`. Check eligibility again before insertion. |
| `processors.add(fn)` | Accept text and read-only options. Return plain text synchronously. This is an explicit transcript access point. |
| `strategies.set(mode, fn)` | Given a field, text and insertion mode, return a guarded undo callback. Maintain selection, validation and binding behavior. |
| `errors.add(fn)` | Receive a translated error key and the originating element. |
| `editors` | Public Tiptap and CodeMirror registration helpers. |

Remove registrations with the corresponding Map or Set `delete` on teardown. No package hook should trigger a business action based on speech.

A host can supply a pinned local registry through its service provider. Only use reviewed server configuration. Include each configured default and picker language in the registry. Retain the same file schema, verify sizes and SHA-256 digests and use separate version directories. The runtime manifest and commands look up the same class. The PHP download URLs are removed from client descriptors. Additional models require ABI, locale, licensing and acceptance tests.

```php
use JoDeveloper\FilamentVoiceInput\Support\ModelRegistry;

$this->app->singleton(ModelRegistry::class, static fn () =>
    new ModelRegistry(base_path('resources/voice/models.json'))
);
```

## Scoped events

Listen on the originating element. Events are non-bubbling and non-composed. They carry no transcript, audio or record identifier. Other scripts on the same origin can still inspect page data. The [privacy guide](../PRIVACY.md) describes the trust boundary.

| Event suffix after `voice-input:` | `event.detail` |
| --- | --- |
| `ready`, `model-loading`, `started`, `paused`, `resumed`, `cancelled` | Empty object |
| `model-progress` | `loaded` and `total` in bytes across recognition assets |
| `model-ready` | `language` |
| `partial`, `completed` | `length` in UTF-16 code units |
| `inserted` | `mode` and `length` |
| `error` | `code` |

```js
field.addEventListener('voice-input:completed', event => {
    localCount.textContent = String(event.detail.length)
})
```
