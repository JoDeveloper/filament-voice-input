# Contributing

Use PHP 8.4, Composer 2, Node 22.13 or newer, npm and the PHP extensions required by Filament and SQLite. Keep the root and demo dependency locks. Avoid application-specific rules and dependencies in the package. Use synthetic, consented or permissively licensed fixtures with provenance. Never commit personal audio, generated speech, transcripts from private sources, vendor trees or trained model files.

## Local verification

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
```

The model preparation script verifies the checked-in WASM and stages it with the pinned Arabic and VAD files. It reuses verified assets on later runs. Copy the two original gzip files into `.work/tinyasr-assets` before running it for a network-free preparation. The root Pest suite needs this directory.

```sh
cd examples/demo
composer install
php artisan package:discover
php artisan filament:assets
php artisan voice-input:install --model-path=../../.work/tinyasr-assets --force
php artisan voice-input:verify
php artisan voice-input:doctor
vendor/bin/phpunit
cd ../..
npx playwright install chromium
npm run browser
```

Playwright starts the demo or reuses a local server on port 8137. Set `DEMO_URL` only for an isolated demo instance. The tests change fields and remove test cache entries in temporary browser profiles. Use `VOICE_SCREENSHOTS=1 npm run browser` to regenerate evidence in `docs/screenshots`. Review changes to timing data before including it. Cross-engine checks and test limitations are described in [browser support](docs/browser-support.md).

## Continuous integration and release

The [PHP matrix](.github/workflows/tests.yml) resolves specific Filament, Livewire and Laravel lines without disabling Composer security policy. The [browser workflow](.github/workflows/frontend.yml) checks type declarations and built files for drift, tests the real demo and runs Chromium. The public workflows use standard Linux runners without artifact uploads or dependency caches. The [Rust workflow](.github/workflows/build-wasm.yml) compares two independent builds and decodes the public WAV. See [WASM instructions](docs/wasm.md). Run `actionlint .github/workflows/*.yml` and review the test logs before publishing.

Use `python3 scripts/package.py` from a clean Git checkout after reviewing `git status --short`. The script includes tracked and non-ignored untracked files. Check the file list before sharing. It refuses common private artifacts. Inspect the ZIP and its checksum, install a fresh extraction, and follow the [publication checklist](docs/delivery.md). No workflow publishes the package.
