# Installation

`jodeveloper/filament-voice-input` is an on-device, multilingual Filament
plugin. It ships the small TinyASR WebAssembly runtime and a generated,
checked-in asset manifest. Administrators install the speech models separately.
The Composer archive excludes all trained weights.

## Composer

Choose one installation method from the Laravel application root. All methods
use Laravel package discovery. The stable v0.3.0 release supports English and
Arabic, including the Gulf and Sudanese Arabic profiles. Arabic remains the
default for existing panel configurations.

### Packagist

The normal installation uses the public Packagist package.

```sh
composer require 'jodeveloper/filament-voice-input:^0.3.0'
```

If Packagist has not indexed a newly published tag yet, use the public GitHub
repository as a temporary Composer VCS source. Remove the VCS repository after
Packagist indexing if your application's dependency policy requires Packagist
only.

```sh
composer config repositories.voice-input vcs https://github.com/JoDeveloper/filament-voice-input.git
composer require 'jodeveloper/filament-voice-input:0.3.0'
```

### Verified release ZIP

Download `filament-voice-input-0.3.0.zip` and its matching `.zip.sha256` file
from the [v0.3.0 GitHub release](https://github.com/JoDeveloper/filament-voice-input/releases/tag/v0.3.0).
Use the named assets for these commands. GitHub's automatic source archives
have different checksums and directory names.

Place both files in your application root. For a fresh installation, verify
the checksum before extracting. Stop if the check fails.

```sh
shasum -a 256 -c filament-voice-input-0.3.0.zip.sha256
mkdir -p packages/jodeveloper
unzip filament-voice-input-0.3.0.zip -d packages/jodeveloper
composer config repositories.voice-input '{"type":"path","url":"packages/jodeveloper/filament-voice-input","options":{"versions":{"jodeveloper/filament-voice-input":"0.3.0"}}}'
composer require 'jodeveloper/filament-voice-input:0.3.0'
```

The package manifest should be at
`packages/jodeveloper/filament-voice-input/composer.json`. Keep this directory
available when deploying from a path repository. The ZIP excludes dependencies
and model weights. Prepare those separately for a disconnected server.

### Upgrading from v0.2.0

Ordinary speech now inserts when recording ends. To review every draft, use
`VoiceInputPlugin::make()->reviewBeforeInsert()` for the panel or
`->voiceReviewBeforeInsert()` on a field. An existing published configuration
with `ui.review_before_insert` set to `true` keeps review enabled. Set it to
`false` to adopt the new default. Review stays inline.

The speech models are unchanged. For a Composer installation with working
models, update the package and refresh its browser files.

```sh
composer require 'jodeveloper/filament-voice-input:^0.3.0'
php artisan voice-input:install --no-model --force
```

Run `php artisan voice-input:verify ar` or `php artisan voice-input:verify en`
for each installed language. Refresh cached Laravel configuration if you
changed it, then open the form online once to refresh the browser cache.

<a id="stable-v020"></a>

### Stable v0.3.0

The default install selects the configured language, initially Arabic. Install
only English with `php artisan voice-input:install --language=en`. To use
[both languages](languages.md), install both bundles on the host.

```sh
php artisan voice-input:install --language=ar --language=en
php artisan voice-input:verify --all
php artisan voice-input:doctor --all
```

When upgrading a host that already has published assets, add `--force` to the install command to replace the old browser files. Leave `--publish-config` off to preserve existing settings. For a disconnected server, add `--model-path=/srv/tinyasr-assets` and provide `ar.tzf.gz` for Arabic, `en-ru-uk.tzf.gz` for English and `silero_vad.onnx.gz` for either. Both models use the same VAD file.

Verify one bundle with `php artisan voice-input:verify en` or `php artisan voice-input:doctor --language=en`. Use `--all` only where both models are expected. Download, update and remove also accept `en` or `ar`. Repeated locale aliases for the same bundle are handled once per command. Removing one server bundle leaves the other in place. Clear the matching browser cache separately in diagnostics.

## Engine assets and model

`voice-input:install` copies the generated files in `dist/` to
`public/vendor/filament-voice-input` by default. Existing files are preserved
unless `--force` is supplied. Add `--no-model` when preparing a build image
that will receive assets separately.

For an Arabic installation, publish the runtime and download the pinned model in two steps.

```sh
php artisan voice-input:install --no-model
php artisan voice-input:download ar
php artisan voice-input:verify
php artisan voice-input:doctor
```

For English, use `php artisan voice-input:download en`, then run
`php artisan voice-input:verify en` and `php artisan voice-input:doctor --language=en`.

The download command uses only the immutable source URLs and SHA-256 values in
`resources/models.json`. It stages the selected `.tzf.gz` model and the
Silero VAD file, verifies size and hash, then atomically activates the version
directory. It does not follow a moving `latest` or branch URL.

For an air-gapped bilingual installation, stage all three files on the server and run the following commands.

```sh
php artisan voice-input:install \
  --language=ar --language=en \
  --model-path=/srv/tinyasr-assets \
  --publish-config
php artisan voice-input:verify --all
php artisan voice-input:doctor --all
```

The directory must contain the exact filenames in the manifest,
`ar.tzf.gz`, `en-ru-uk.tzf.gz` and `silero_vad.onnx.gz` for a bilingual install.
An Arabic-only install needs the Arabic model and VAD, while an English-only
install needs the English model and VAD. A size or hash mismatch aborts before
activation and leaves any previous verified model in place.

After verification, [register the plugin and enable a field](../README.md#quick-start).

## Model administration

Use `php artisan voice-input:models` to list the pinned bundles and their
verification state. `php artisan voice-input:update ar --model-version=<manifest-version>`
requires the version to exist in the checked-in manifest. The command refuses
an arbitrary or unverified version. Remove a server-side bundle with
`php artisan voice-input:remove-model ar --force` or
`php artisan voice-input:remove-model en --force`. Browser Cache Storage is a
separate cache and must be removed by the package diagnostics UI.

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

## Deploying, upgrading and uninstalling

Server-side setup requires the host PHP and Filament dependencies only. Run `php artisan voice-input:install --no-interaction` for an unattended network installation or specify `--model-path` for a prepared directory. For a separate download step use `--no-model` first. The retry count for `voice-input:download ar --retries=3` or `voice-input:download en --retries=3` is the maximum number of attempts per file. The defaults publish to `public/vendor/filament-voice-input`. Preserve the gzip files as binary payloads without an automatic `Content-Encoding: gzip` transformation. Use `application/wasm` for WASM, appropriate JS/CSS MIME types and correct HTTPS paths. A proxy that decompresses model files changes the bytes and fails verification.

Hosts can publish both config files with `php artisan vendor:publish --tag=voice-input-config` and translations with `php artisan vendor:publish --tag=voice-input-translations`. Rebuild the host's config cache after changes. Blade uses the package manifest to supply integrity attributes for the main JS and CSS. Publish matching versions together.

1. Test each new package and model revision in a separate deployment directory. Review changes to the registry, dependency locks, notices and runtime ABI. Back up local overrides.
2. Republish the built assets with `php artisan voice-input:install --no-model --force`. Keep `--publish-config` off to protect your edited configuration.
3. Use `php artisan voice-input:models` and select the exact version in that build. For this build the command is `php artisan voice-input:update ar --model-version=39021c5372df3d311c9968583c60331e03ab097b`. Add `--model-path=/srv/tinyasr-assets` for a local update or `--force` to replace a damaged bundle. Laravel reserves `--version` for its own CLI.
4. Run `voice-input:verify` and `voice-input:doctor` before directing traffic to the release. Load and verify the new cache while connected. Retain the old release and versioned assets for rollback until the new ones pass acceptance. A failed activation attempts to restore the old directory. Deploy during a maintenance window when replacing a revision in place.
5. For uninstall, use the diagnostics component to clear each browser's voice cache while it remains available. Run `php artisan voice-input:remove-model ar` for Arabic and `php artisan voice-input:remove-model en` for English, confirming each installed bundle. Use `--force` only for intentional unattended removal. Remove panel registration, macros in application schemas, diagnostics views and host extension scripts, then run `composer remove jodeveloper/filament-voice-input`. After review remove only the package-owned public assets and any unneeded overrides. Refresh the host caches. The package creates no database tables.
