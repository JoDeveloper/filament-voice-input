# Contributing

Use PHP 8.4, Composer 2, Node 22.13 or newer, npm and the PHP extensions required by Filament and SQLite. Commit the demo application's Composer lockfile and the root npm lockfile. The library's root `composer.lock` stays local. Avoid application-specific rules and dependencies in the package. Use synthetic, consented or permissively licensed fixtures with provenance. Never commit personal audio, generated speech, transcripts from private sources, vendor trees or trained model files.

## Local verification

GitHub Actions is temporarily manual-only. Pushes and pull requests do not start hosted checks. Before pushing, run the PHP matrix, frontend and browser tests, and WASM builds locally. This requires Git, Python 3.10 or newer, PHP 8.3 and 8.4, and the [pinned Rust toolchain](docs/wasm.md) in addition to the tools above.

```sh
composer verify -- --matrix --wasm --parallel
```

For a quicker check during development, use the default suite.

```sh
composer verify
```

The runner tests a fresh extraction in `.work/` with freshly resolved library dependencies and locked demo and npm dependencies. It checks private-file exclusions, source provenance, both Composer manifests, dependency advisories, Pint, PHPStan, TypeScript, ESLint, Pest, Vitest, generated files, model hashes and English and Arabic WASM decodes. It installs the demo into the temporary copy, selects an available loopback port, runs PHPUnit and Chromium, then exercises five extra recordings. A failure exits nonzero. Browser failures leave Playwright evidence in `.work/verify-*-results`. Successful checks write a source ZIP and checksum in `release/`. The script includes nonignored working-tree additions, so review `git status --short` first. Nothing is pushed or tagged.

The first run needs registry and Playwright downloads plus the pinned model files. Subsequent runs reuse verified model files from `.work/tinyasr-assets`. Audits and dependency resolution still need network access. The script ignores `DEMO_URL` and never points the tests at a running application.

| Additional command | Extra checks |
| --- | --- |
| `composer verify -- --stress` | 100 consecutive recordings in one Chromium session and a 180-second recording in another. |
| `composer verify -- --matrix` | PHP 8.3 with Laravel 12 and Filament 4 and 5, PHP 8.4 with Laravel 13 and Filament 5. Set `PHP83_BIN` and `PHP84_BIN` to select local executables. |
| `composer verify -- --wasm` | Two independent Rust builds per variant, byte comparisons and English and Arabic smoke checks. Install the [pinned toolchain](docs/wasm.md) first. |
| `composer verify -- --engines` | WebKit and Firefox with injected Web Audio, Chromium CSP and two emulated touch devices. |
| `composer verify -- --host` | Fresh Filament 4 and 5 hosts, model removal and recovery, Laravel config and view caches. |
| `composer verify -- --upgrade-from PATH_TO_ZIP` | Also upgrade, roll back and upgrade again in the Filament 5 app. Check every published asset, the host configuration and an unrelated public file at each step. |
| `composer verify -- --full` | All extended checks. |
| `composer verify -- --parallel` | Run independent extended checks concurrently when selected, then run browser scenarios with three workers. |

For a private release, combine `--full` with `--upgrade-from` and a trusted earlier local build. Keep its matching `.zip.sha256` beside it. The earlier code is installed and executed. Without that option the host check starts from a fresh installation of the current version.

For an already installed demo, run `npm run stress` for the 100-cycle test or `VOICE_STRESS_CYCLES=10 VOICE_STRESS_LONG=1 npm run stress` for a shorter loop plus a three-minute capture. The fake microphone loops the public CC0 recording. The test checks the Arabic transcript, worker reuse, track shutdown and page teardown. Browser heap and page task-time samples help spot changes between runs. They do not measure total process memory or device CPU use.

## Running individual checks

```sh
composer install
npm ci
node scripts/prepare-models.mjs
composer validate --strict
vendor/bin/pint --test src config resources/lang tests
vendor/bin/phpstan analyse --memory-limit=512M
vendor/bin/pest
npm run typecheck
npm run lint
npm test
npm run build
npm run types
npm run verify -- .work/tinyasr-assets
node --experimental-strip-types scripts/run-tinyasr.mjs tests/Fixtures/audio/arabic_cc0_almais_16khz.wav
TINYASR_LANGUAGE=en node --experimental-strip-types scripts/run-tinyasr.mjs tests/Fixtures/audio/english_cc0_available_16khz.wav
```

The model preparation script verifies the checked-in WASM and stages it with the pinned English, Arabic and VAD files. It reuses verified assets on later runs. Copy the three original gzip files into `.work/tinyasr-assets` before running it for a network-free preparation. The root Pest suite needs this directory.

```sh
cd examples/demo
composer install
php artisan package:discover
php artisan filament:assets
php artisan voice-input:install --language=ar --language=en --model-path=../../.work/tinyasr-assets --force
php artisan voice-input:verify --all
php artisan voice-input:doctor --all
vendor/bin/phpunit
cd ../..
npx playwright install chromium
npm run browser
```

Playwright starts the demo or reuses a local server on port 8137. Set `DEMO_URL` only for an isolated demo instance. The tests change fields and remove test cache entries in temporary browser profiles. Use `VOICE_SCREENSHOTS=1 npm run browser` to regenerate evidence in `docs/screenshots`. Review changes to timing data before including it. Cross-engine checks and test limitations are described in [browser support](docs/browser-support.md).

## Continuous integration and release

To run hosted checks when runner capacity is available, open **Actions**, select a workflow, choose **Run workflow** and select the branch. Start **PHP tests**, **Frontend and browser tests** and **TinyASR WASM** separately to run all five jobs. Local results do not update GitHub check statuses.

If a job fails before checkout, read the annotation on the run summary. For payment or spending-limit errors, the account owner can check [GitHub billing settings](https://github.com/settings/billing). Once resolved, use **Re-run failed jobs** on the affected run to check the same commit.

The [PHP matrix](.github/workflows/tests.yml) resolves specific Filament, Livewire and Laravel lines without disabling Composer security policy. The [browser workflow](.github/workflows/frontend.yml) checks type declarations and built files for drift, tests the real demo and runs Chromium. The workflows use standard Linux runners without artifact uploads or dependency caches. The [Rust workflow](.github/workflows/build-wasm.yml) compares two independent builds and decodes the public WAV. See [WASM instructions](docs/wasm.md). Run `actionlint .github/workflows/*.yml` and review the test logs before publishing.

Use `python3 scripts/package.py` from a clean Git checkout after reviewing `git status --short`. The script includes tracked and non-ignored untracked files. Check the file list before sharing. It refuses common private artifacts. Inspect the ZIP and its checksum, install a fresh extraction, and follow the [publication checklist](docs/delivery.md). No workflow publishes the package.

Check both downloads before publishing. GitHub uses `.gitattributes` for the smaller Composer archive. Run `git archive --format=zip HEAD -o .work/dist.zip` and inspect it with `unzip -Z1 .work/dist.zip`. Confirm the runtime and TinyASR source files are present and the demos, tests and Composer lockfiles are absent. Attach the full source ZIP and its checksum to a draft release for the tested commit. Verify the uploaded digests before publishing. Published releases from v0.4.1 onward are immutable.

## Arabic processing and mobile browsers

For a running local demo, use `npm run browser:mobile`. Set `DEMO_URL` for a different loopback port. The command checks the Pixel 7 and iPhone 13 browser profiles with the public English and Arabic recordings. It records only test metadata in `.work/mobile/latest.json`. This is emulation. [Hardware results](docs/browser-support.md) are separate.

When comparing two builds with Arabic number support, use the synthetic benchmark with the same Arabic locale and number parser on both sides. Keep the benchmark inputs and normalization rules consistent.
