# Changes

## 0.7.0 · 2026-12-30

- Say a product name, price and quantity in order in English or Arabic. “Rose, twelve, three” and “ورد، عشرين، ثلاثة” work without field names or a currency. You can also use an English product name with Arabic numbers.
- Voice to Form checks for a pause when the recognizer combines two numbers. It leaves ambiguous readings in the transcript for review. Spoken labels still work for individual fields and notes.
- Both live demos include a product example you can try with or without a microphone.

**Upgrading from 0.6.5** — run `composer require 'jodeveloper/filament-voice-input:^0.7.0'`, then `php artisan voice-input:install --no-model --force --no-interaction` and `php artisan voice-input:verify --all`. The speech models are unchanged.

## 0.6.5 · 2026-12-30

- Fixed an intermittent loss of the spoken English price between the product name and quantity when recording stopped. The final reading still takes precedence over temporary values.
- The English and Arabic demos now show a **Start recording** button, an example of what to say and instructions for stopping.

**Upgrading from 0.6.4** — run `composer require 'jodeveloper/filament-voice-input:^0.6.5'`, then `php artisan voice-input:install --no-model --force --no-interaction` and `php artisan voice-input:verify --all`. The speech models are unchanged.

## 0.6.4 · 2026-12-30

- Voice to Form automatically applies recognized values to empty fields when a fresh recording ends. Ordinary numbers, including prices and quantities, no longer require a separate insertion or selection step.
- Stopping can trigger the host form's normal Livewire updates. The plugin leaves saving to the user. Existing values and manual edits require explicit selection to replace.
- Typed instructions and examples still use **Review fields** and **Apply selected**. Conflicting readings, interrupted or limited sessions and offline drafts never apply automatically. Single-field dictation is unchanged.

**Upgrading from 0.6.3** — run `composer require 'jodeveloper/filament-voice-input:^0.6.4'`, then `php artisan voice-input:install --no-model --force --no-interaction` and `php artisan voice-input:verify --all`. Both speech models are unchanged.

## 0.6.3 · 2026-12-30

- Preview recognized values in eligible empty Voice to Form fields while recording. Arabic and English can appear together, and previews may change as recognition continues.
- Stop to review the completed suggestions. **Apply selected** sends approved values through the host form's Livewire events. Existing values stay protected until selected for replacement.
- Cancelling clears voice previews without removing manually entered field values. Deselecting a suggestion removes its preview. Typing in a field gives you control of that field for the rest of the recording.

**Upgrading from 0.6.2** — run `composer require 'jodeveloper/filament-voice-input:^0.6.3'`, then `php artisan voice-input:install --no-model --force --no-interaction` and `php artisan voice-input:verify --all`. Run `php artisan voice-input:doctor --all` to check the installation. Model bundles are unchanged.

## 0.6.2 · 2026-12-29

- Show Arabic and English together in the live preview for single-field dictation and Voice to Form, without switching languages or stopping the recording. Words can change as you continue speaking.
- Reuse the streaming transcript for longer phrases so live checks for short names leave time to process incoming speech.
- Review the completed text or form draft for corrections, especially product names and numbers.

**Upgrading from 0.6.1** — run `composer require 'jodeveloper/filament-voice-input:^0.6.2'`, then `php artisan voice-input:install --no-model --force --no-interaction` and `php artisan voice-input:verify --all`. Run `php artisan voice-input:doctor --all` to check the installation.

## 0.6.1 · 2026-12-29

- Single-field dictation recovers short English names in continuous Arabic speech and keeps linking words between successive names.
- Voice to Form checks the audio around short text values when the first pass misses a name. Price and quantity keep their separate numeric review.
- Both [demo languages](https://filament-voice-input-demo.jodeveloper8.workers.dev/#dictation) include a quick switching example. Check the final spelling before inserting.

**Upgrading from 0.6.0** — run `composer require 'jodeveloper/filament-voice-input:^0.6.1'`. If both models are already installed, refresh the runtime with `php artisan voice-input:install --language=ar --language=en --no-model --force` and run `php artisan voice-input:verify --all`. The model bundles are unchanged.

## 0.6.0 · 2026-12-29

- Dictate Arabic and English in the same text input or textarea when both built-in models are enabled. Both listen to one recording. The final transcript combines the two readings on your device after you stop.
- Review spoken numbers and identifiers in either language, including edits to the draft. Keep the alternative reading when the models disagree about digits.
- Try “طلبت عطر Blue Rose من المتجر اليوم” in the [Arabic demo](https://filament-voice-input-demo.jodeveloper8.workers.dev/ar/#dictation) or [English demo](https://filament-voice-input-demo.jodeveloper8.workers.dev/#dictation). Short names and rapid language changes can still be misheard. A brief pause around a name helps.

**Upgrading from 0.5.0** — run `composer require 'jodeveloper/filament-voice-input:^0.6.0'`, then `php artisan voice-input:install --language=ar --language=en --force` and `php artisan voice-input:verify --all`. Enable both languages on the field or panel. Single-language installations still work.

## 0.5.0 · 2026-12-29

- Use Arabic and English together in one Voice to Form recording. Say “الاسم Blue Rose السعر عشرون والكمية ثلاثة” and review the name and amounts after stopping.
- Recognize short text values in the other language on the device. Both speech models listen to the same microphone. TinyLID checks the language of each short text value between field labels.
- Try the mixed examples in the [Arabic](https://filament-voice-input-demo.jodeveloper8.workers.dev/ar/) and [English](https://filament-voice-input-demo.jodeveloper8.workers.dev/) demos. Ordinary single-field dictation keeps its language selection.

**Upgrading from 0.4.x** — run `composer require 'jodeveloper/filament-voice-input:^0.5.0'`, then `php artisan voice-input:install --language=ar --language=en --force` and `php artisan voice-input:verify --all`. The English bundle now includes `tinylid.bin.gz`.

## 0.4.2 · 2026-12-29

- Use Arabic field names to help the recognizer separate price and quantity without a currency. Try “السعر عشرون والكمية ثلاثة” for a price of 20 and a quantity of 3.
- Show a currency-free example in the Arabic demo and explain how to use Arabic and English in the same form.

**Upgrading from 0.4.1** — update Composer, then run `php artisan voice-input:install --language=ar --language=en --no-model --force` and `php artisan voice-input:verify --all` if you already have both models. The model files are unchanged.

## 0.4.1 · 2026-12-29

- Try voice-to-form in the [English](https://filament-voice-input-demo.jodeveloper8.workers.dev/) and [Arabic](https://filament-voice-input-demo.jodeveloper8.workers.dev/ar/) demos. Dictate or load an example, review the four product fields and choose which values to apply. Single-field dictation is still available.
- Pin all GitHub Actions to commit SHAs and schedule weekly Dependabot updates with a cooldown.
- Update the demo application's locked versions of Livewire, CommonMark, EmailValidator and Nette PHP Generator.
- Exclude the library lockfile, demos, tests and development files from Composer downloads. The full source ZIP includes the examples and build tools.
- Publish immutable GitHub releases starting with v0.4.1.

**Upgrading from 0.4.0** — update the Composer package. The runtime and speech models are unchanged.

## 0.4.0 · 2026-12-29

- Add voice-to-form for declared text, integer and decimal fields. Review proposed changes before applying them, using the existing voice input package and panel plugin.
- Keep live transcription in text fields, with inline controls for pausing, resuming, reviewing and inserting a draft.
- Keep Arabic as the default language. Offer Arabic and English through the language picker, and use the Arabic model for Arabic locale variants.
- Keep the existing model weights unchanged.

**Upgrading from 0.3.1** — update Composer, then run `php artisan voice-input:install --language=ar --language=en --no-model --force` to refresh the runtime when both models are already installed. Run `php artisan voice-input:verify --all`.

## 0.3.1 · 2026-12-28

- Automatic voice input skips email fields, including types set after field creation. Use `->voiceInput()` to opt an eligible email field back in. Passwords, sensitive names and state paths, disabled, hidden and read-only fields remain protected.
- Keep generated assets, downloaded models and the local ignore file out of Git across installs, upgrades and branch switches. The application's root `.gitignore` stays unchanged.
- Show distinct Arabic and English guidance for missing server files, failed downloads, offline use, failed verification and unsupported browsers.
- Document [deployment, offline installation and recovery](docs/installation.md). The model revision, configuration, Arabic default and automatic insertion are unchanged.

**Upgrading from 0.3.0** — update Composer, then run `php artisan voice-input:install --no-model --force` only if your models are already present. Run `php artisan voice-input:verify ar` for Arabic or `php artisan voice-input:verify --all` for both bundles.

## 0.3.0 · 2026-12-28

Dictation now stays in the form. A text input shows live words and a Stop button. A textarea adds a footer with Pause, Resume, Cancel and Done. The waveform follows microphone levels and respects reduced motion.

**Changed default** — ordinary speech inserts when recording ends. Use `->voiceReviewBeforeInsert()` on a field or `->reviewBeforeInsert()` on the panel plugin to check every draft. Existing published settings still apply. Numbers and protected replacements get an inline review. Offline drafts wait for an explicit insert after reconnection.

**Upgrading from 0.2.0** — use the Composer constraint `^0.3.0` and refresh the browser assets with `php artisan voice-input:install --no-model --force`. The speech models are unchanged. See the [upgrade guide](docs/installation.md#upgrading-from-v020).

- Preview provisional words without updating Livewire. Cancel preserves the original field and Undo restores the previous value after insertion.
- Keep recording through a Livewire refresh of the same field and guard against writes to a replaced or changed field.

- Reuse microphone filter coefficients and a bounded sample buffer to reduce work during recording.
- Shorten the wait after Stop on browsers with relaxed SIMD. TinyASR still processes the final frame and performs the full-context transcription. See the [paired measurements](docs/performance.md).

## 0.2.0 · 2026-12-28

This stable release brings English dictation to Filament 4 and 5. Arabic remains the default. Users choose a language before recording.

**Upgrading from 0.1.1** — update the Composer constraint to `^0.2.0`, then run `php artisan voice-input:install --language=ar --language=en --force` to refresh browser assets and install both models. For Arabic alone, omit `--language=en`. See [installation and upgrades](docs/installation.md).

- Add [English dictation](docs/languages.md) and language choices for panels and fields. Preserve Arabic defaults and number review.
- Install and verify selected models with repeatable `--language` options. Manage each offline cache independently in diagnostics.
- Add English dictionary corrections, optional punctuation commands and mandatory review for recognized numeric content. Keep the UI locale independent of the recording language.
- Test recorded English and Arabic, failed downloads, offline switching, both WASM builds and mobile browser profiles. Model weights remain outside the distribution.

### Arabic improvements since 0.1.1

- Preserve leading zeros after phone and transfer labels and recognize separate digits joined by Arabic waw.
- Offer conversion for numbers typed during review. Preserve the original reading and require explicit insertion. Check Arabic-Indic and Persian identifiers using the same conservative second pass.
- Add mobile touch checks and a paired benchmark option. See [real-voice results and device limits](docs/preview-0.1.2.md).

## 0.1.1 · 2026-12-28

First stable release on the private GitHub repository. This release includes both 0.1.1 previews and keeps the runtime from alpha.2 unchanged.

- Compare conflicting identifier readings and convert spoken numbers to digits during manual review.
- Reduce repeated decoding work on supported browsers, prepare assets in parallel and reuse verified model files after updates.
- Follow the [English](README.md) or [Arabic](README.ar.md) quick start to install the current version. The [installation guide](docs/installation.md) also covers the verified ZIP and offline setup.

## 0.1.1-alpha.2 · Private Arabic recognition preview

- Recheck eligible spoken IDs in an isolated audio window. Keep both readings for review and support explicit, reversible conversion of Arabic number words.
- Reduce repeated full-context work in the accelerated Rust build while preserving streaming and final decoding. Reuse verified model bytes on worker and WASM updates.
- Add Arabic number regression tests, browser disagreement tests and paired evaluation on clean and noisy Arabic. See [methods and results](docs/recognition.md).

## 0.1.1-alpha.1 · Private performance preview

- Use a feature probe to select a faster SIMD implementation on supported browsers. Retain the pinned portable binary and verified portable caches.
- Download the five independent assets concurrently. Verify all five before installation and cancel related requests on failure.
- When preload is explicitly enabled, prepare one reusable worker within the configured idle timeout. Privacy mode and a zero idle timeout retain asset-only preload.
- Add paired real-browser and WASM benchmarks. See [measured performance and limitations](docs/performance.md).

## 0.1.0 · First private stable build

- Keep recognition local and retain the Arabic review safeguards from rc.3.
- Refuse redirected publication paths, including parent directories. Report retained bytes after an interrupted cache installation.
- Run strict TypeScript checks for unit tests, browser tests and production code. Test the actual AudioWorklet processor, TinyASR ABI and worker, dialog and dictation lifecycle directly.
- Exercise the full release suite with `composer verify -- --full --parallel --upgrade-from release/filament-voice-input-0.1.0-rc.4.zip`.

## 0.1.0-rc.4 · Private testing

- Handle blocked browser storage and quota errors during model installation and cleanup.
- Test field and panel configuration, all seven Artisan commands, editor and extension APIs, diagnostics privacy and offline asset management.
- Exercise a separate Filament 4 app and a mirrored Filament 5 installation, including upgrade, rollback, model removal and recovery.

## 0.1.0-rc.3 · Private testing

- Require review of detected numbers before automatic insertion. Preserve identifiers, money, dates, links and domain terminology in Arabic and mixed-language text.
- Allow a new recording as soon as the cancelled microphone track closes, even if the earlier worker is still shutting down.
- Improve touch controls, narrow screens, landscape review, keyboard access and fallback to manual typing.
- Check browser capabilities and exact keyboard shortcuts. Reduce page-wide rescans when unrelated elements change.
- Add Firefox and WebKit recognition smoke tests to local CI, type-check browser tests and compare Arabic recognition against the synthetic baseline.

## 0.1.0-rc.2 · Private testing

- Bind Undo to the original field, Livewire component and row so a reused input cannot restore the previous record's value.
- Discard failed recognition workers and reject late replies. A new recording reloads verified assets.
- Give simultaneous model downloads independent cancellation and progress, and clean up stale browser model versions after a successful update.
- Test interrupted capture, rapid cancellation, device loss and the 180-second recording limit.
- Add isolated local CI with `composer verify` and an extended run with `composer verify -- --full`. The extended run includes 100 consecutive recordings, a three-minute capture, independent Rust builds and the PHP matrix.

## 0.1.0-rc.1 · 2026-12-27 · Private testing

- Set PHP 8.3 as the minimum to support patched OpenSpout releases required by the Filament dependency graph.
- Added opt-in Filament macros, dedicated text controls, per-panel permissions and scoped resource defaults.
- Integrated the pinned TinyASR single-thread WASM build, Arabic model installation, model verification and browser cache management.
- Added real-time Arabic preview, local corrections, review, guarded text insertion, undo, diagnostics and Arabic and English translations.
- Added explicit plain-text, search, Tiptap and CodeMirror bindings, seven Artisan commands and a separate Arabic Filament demo.
- Included the Rust source snapshot, checksums, license notices, repeatable tests and performance evidence.

See [the delivery report](docs/delivery.md) for test coverage and known limits.
