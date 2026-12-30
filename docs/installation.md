# Installation and production deployment

The package includes the TinyASR browser runtime. Install the speech models
separately with Artisan. Arabic-only dictation remains the default for a field.
When built-in TinyASR has both `ar` and `en` enabled and installed, a single
field or Voice to Form can recognize both languages in one recording, without
a language picker. The English bundle supplies TinyLID to help recognize short
names spoken in the other language.

Run the commands from the Laravel application root. See [compatibility](compatibility.md)
for the PHP, Laravel, Filament and Livewire combinations. Laravel discovers
the service provider automatically. You can use the package without publishing
configuration, building JavaScript or adding application checks.

## Fresh installation

Install from Packagist and prepare Arabic. The install command publishes the
runtime and downloads the selected model and its voice activity detector (VAD).
`--no-interaction` accepts the download without prompting.

```sh
composer require 'jodeveloper/filament-voice-input:^0.6.3'
php artisan voice-input:install --language=ar --no-interaction
php artisan voice-input:verify ar
php artisan voice-input:doctor --language=ar
```

For a fresh bilingual installation, use this sequence instead.

```sh
composer require 'jodeveloper/filament-voice-input:^0.6.3'
php artisan voice-input:install --language=ar --language=en --no-interaction
php artisan voice-input:verify --all
php artisan voice-input:doctor --all
```

For English only, select `--language=en` and use `voice-input:verify en`
and `voice-input:doctor --language=en`. Use `--all` only when both bundles
are expected. Without a language option, install, verify and doctor select
the configured default. For bilingual Voice to Form, install both bundles.
The browser downloads the models on first use.
[Register the plugin and enable a field](../README.md#quick-start), then
[choose the languages](languages.md) to offer. Serve the panel over HTTPS
or localhost.

## Upgrading to v0.6.3

Update the dependency in development and include both Composer files in
the application release.

```sh
composer require 'jodeveloper/filament-voice-input:^0.6.3'
```

Version 0.6.3 previews recognized values in eligible empty Voice to Form
fields while the user speaks. It preserves existing values and keeps preview
updates out of Livewire until the user selects **Apply selected**. Refresh the
published runtime and manifest without downloading models:

```sh
php artisan voice-input:install --no-model --force --no-interaction
php artisan voice-input:verify --all
php artisan voice-input:doctor --all
```

Model files are unchanged from v0.5.0. If either required model is missing,
install or restore it using the model recovery steps below.

If one requested model is unavailable, dictation uses the available model;
that recording will not recognize the missing language. If neither is
available, restore the bundles before recording. Arabic-only configuration
continues to start in Arabic. To enable bilingual field dictation, configure
both languages on the panel or field, as described in [language settings](languages.md).

During mixed-language dictation, the live preview combines Arabic and English
as the user speaks, with a brief recognition delay. Words can change as more
audio arrives, and the completed transcript may be corrected when recording
ends. Speak naturally, including short English product names in Arabic
sentences. Review names and numbers before using the transcript.
The bilingual pass holds the current recording in a transient in-memory audio
buffer up to the configured maximum recording duration. The buffer is cleared
after recognition.

Voice to Form previews eligible empty field values during recording. These
values remain provisional until review and **Apply selected**. The adapter
does not dispatch input or change events during preview. Cancelling, clearing,
deselecting a suggestion or editing over it removes that preview. Manually
entered values are preserved. Existing form values remain unchanged unless
the user explicitly selects them for replacement.

For a new public release directory or an air-gapped server, follow
[preserve models across deployments](#preserve-models-across-deployments) and
install from the prepared local directory.

## Upgrading to v0.5.0

Update the dependency in development and include both Composer files in
the application release.

```sh
composer require 'jodeveloper/filament-voice-input:^0.5.0'
```

Voice to Form now uses both language models and TinyLID. Install both bundles
to use bilingual form dictation, including on an application that previously
installed only Arabic. The English bundle includes the new detector.

```sh
php artisan voice-input:install --language=ar --language=en --force --no-interaction
php artisan voice-input:verify --all
php artisan voice-input:doctor --all
```

For a new public release directory or an air-gapped server, follow
[preserve models across deployments](#preserve-models-across-deployments) and
install from the prepared local directory. To keep using ordinary Arabic-only
single-field dictation, install and verify only Arabic.

`--no-model` skips model installation and downloads, including local
`--model-path` copies. Use it only if the required models are already present
in the target public directory. Otherwise the command can succeed without the
files that dictation needs. Restore missing bundles before switching traffic.

`--force` replaces changed runtime files. If you published the configuration,
keep `language` set to `ar`. Set `languages` to `['ar']` for immediate Arabic
dictation or `['ar', 'en']` to show the picker. Remove any entries other than
`ar` and `en`. Keep automatic insertion as before, or use the existing
[field options](filament.md). Automatic activation skips email inputs. Explicit
`->voiceInput()` still enables an eligible email field.

### Upgrading from v0.2.0

Ordinary speech now inserts when recording ends. To review every draft, use
`VoiceInputPlugin::make()->reviewBeforeInsert()` for the panel or
`->voiceReviewBeforeInsert()` on a field. An existing published configuration
with `ui.review_before_insert` set to `true` keeps review enabled. Set it to
`false` to adopt the new default. Review stays inline.

Follow the [v0.5.0 upgrade steps](#upgrading-to-v050) above.

<a id="stable-v020"></a>
<a id="stable-v030"></a>

## Preserve models across deployments

The default directory is `public/vendor/filament-voice-input`. Its generated
`.gitignore` ignores itself, runtime files and models, including after branch
switches or repeat installs. Leave the application root ignore file alone.
Git continues to track any files already in the index. New checkouts and
deployments that replace `public/` need their own copy of the models.

**On a connected build host**, install the locked dependencies. Use the
following command for each release.

```sh
composer install --no-dev --prefer-dist --optimize-autoloader --no-interaction
```

**Prepare the model files once** from a verified bilingual installation.
The directory below is an example persistent location writable by the
deployment user. Version v0.5.0 pins these model assets to one TinyASR revision.

```sh
set -e
php artisan voice-input:verify --all
models=public/vendor/filament-voice-input/models
revision=39021c5372df3d311c9968583c60331e03ab097b
mkdir -p /srv/tinyasr-assets
cp "$models/ar/$revision/ar.tzf.gz" /srv/tinyasr-assets/
cp "$models/ar/$revision/silero_vad.onnx.gz" /srv/tinyasr-assets/
cp "$models/en/$revision/en-ru-uk.tzf.gz" /srv/tinyasr-assets/
cp "$models/en/$revision/tinylid.bin.gz" /srv/tinyasr-assets/
```

The compressed English bundle contains about 31.9 MiB of ASR model data,
3.7 MiB of TinyLID data and 1.8 MiB of VAD data. Arabic uses about 29.8 MiB
of ASR model data and 1.8 MiB of VAD data. For Arabic only, verify `ar` and
skip the English and TinyLID copies. You can also preserve the entire versioned
`models/` tree as a deployment artifact. A tree created before v0.5.0 may not
contain `tinylid.bin.gz`. Include that file before installing the English bundle. Use real directories under the public path. The installer rejects
symlinked asset and model paths.

## Offline installation and fresh release directories

Transfer the application with its installed dependencies and the prepared
model files to the target. Place the compressed files side by side in
`/srv/tinyasr-assets`. For a bilingual release run

```sh
set -e
php artisan voice-input:install --language=ar --language=en \
  --model-path=/srv/tinyasr-assets --force --no-interaction
php artisan voice-input:verify --all
php artisan voice-input:doctor --all
```

For an Arabic-only release run

```sh
set -e
php artisan voice-input:install --language=ar \
  --model-path=/srv/tinyasr-assets --force --no-interaction
php artisan voice-input:verify ar
php artisan voice-input:doctor --language=ar
```

`--model-path` installs from disk without a download. The installer checks
size and SHA-256 before activating each bundle. Use the exact compressed
files pinned in the [registry](../resources/models.json). Serve the bytes
unchanged, without adding `Content-Encoding: gzip` to model responses.
Serve WASM as `application/wasm`. Switch traffic only after both checks
succeed. Keep the previous release and its models for rollback.

## Recover missing or damaged files

```sh
php artisan voice-input:models
php artisan voice-input:verify ar
php artisan voice-input:doctor --language=ar
```

- **Missing or stale runtime** — republish with `php artisan voice-input:install --no-model --force`. This refreshes the runtime and manifest only.
- **Missing model, VAD or TinyLID** — download the affected bundle. TinyLID ships with English. An existing damaged directory requires `--force`. On a disconnected host repeat the offline installation.
- **Checksum or size mismatch** — replace the affected bundle and check for proxy decompression or an HTML error page served instead of the binary file.
- **Download failure** — check connectivity to the pinned source. `--retries=3` allows up to three attempts per file.
- **Server checks pass but the browser reports missing files** — confirm the public URL serves the expected files. HTTP 404 and 410 indicate missing server files. Check [browser diagnostics](troubleshooting.md) and reinstall the affected language in the browser while online if its cache is missing or corrupt.

To replace Arabic on a connected server run

```sh
php artisan voice-input:download ar --retries=3 --force
php artisan voice-input:verify ar
php artisan voice-input:doctor --language=ar
```

To add English to a working Arabic installation run

```sh
php artisan voice-input:download en --retries=3
php artisan voice-input:verify en
php artisan voice-input:doctor --language=en
```

Offline recognition requires a separate verified browser cache for each language.
Load each language once while connected and keep the page open. Audio stays
on the user's device. See [offline behavior](offline.md) for Livewire limits.

## Verified release ZIP

Download the named release ZIP and its matching checksum from
[GitHub Releases](https://github.com/JoDeveloper/filament-voice-input/releases)
when available. GitHub's automatic source archives use different checksums
and directory names. Place both files in the application root. For a fresh
installation, stop if the checksum fails.

```sh
set -e
shasum -a 256 -c filament-voice-input-0.6.3.zip.sha256
mkdir -p packages/jodeveloper
unzip filament-voice-input-0.6.3.zip -d packages/jodeveloper
composer config repositories.voice-input '{"type":"path","url":"packages/jodeveloper/filament-voice-input","options":{"versions":{"jodeveloper/filament-voice-input":"0.6.3"}}}'
composer require 'jodeveloper/filament-voice-input:0.6.3'
```

Keep the extracted path available during deployment. The ZIP excludes
dependencies and model weights. Follow the Artisan steps above.

## Model administration

An explicit update accepts only the pinned version for the selected language.
For v0.5.0, these commands update both bundles to the pinned revision,
including TinyLID in the English bundle.

```sh
php artisan voice-input:models
php artisan voice-input:update ar --model-version=39021c5372df3d311c9968583c60331e03ab097b --force
php artisan voice-input:update en --model-version=39021c5372df3d311c9968583c60331e03ab097b --force
php artisan voice-input:verify --all
```

Add `--model-path=/srv/tinyasr-assets` to the update command for a local
source. Use `--force` to replace a damaged installation.

## Verification and diagnostics

`voice-input:verify` compares the public manifest with the package build
manifest before checking every published file. This prevents a tampered public
manifest from supplying its own trusted hashes. `voice-input:doctor` checks
server-side files and explicitly reports that secure-context, microphone
permission, browser WebAssembly, cache quota and network checks happen in the
browser diagnostics component.

## Configuration

The package defaults to `/vendor/filament-voice-input`. To use a different
public URL, publish the configuration and set
`filament-voice-input.assets.base_url`. It must remain a same-origin absolute path. The package does not register a Service Worker globally.

Publishing settings is optional. To customize defaults, use
`php artisan vendor:publish --tag=voice-input-config`. For translations use
`php artisan vendor:publish --tag=voice-input-translations`. Rebuild cached
configuration after changing it. Deploy the runtime and manifest together
so that the scripts and styles match the integrity attributes in the page.

## Uninstall

1. Clear each browser's voice cache in diagnostics while the panel is available.
2. Run `php artisan voice-input:remove-model ar` for Arabic and `php artisan voice-input:remove-model en` for English. Confirm each removal.
3. Remove plugin registration, field macros, diagnostics views and any extensions. Run `composer remove jodeveloper/filament-voice-input`.
4. Review and remove only package-owned public assets and unused overrides. Refresh the host caches. The package creates no database tables.
