# Compatibility matrix

The [v0.3.0 test results](#package-test-execution) cover Laravel 12 and 13. The table below records the earlier v0.2.0 dependency resolution performed on 28 December 2026 with PHP 8.4.29 and Composer 2.10.3. Each check used an isolated project under `.work/compat/`, so it does not change an application lock file.

| Laravel | Filament | Livewire | Resolution | Resolved versions |
| --- | --- | --- | --- | --- |
| 13.x | 5.x | 4.x | Passed | Laravel 13.49.0, Filament 5.12.7, Livewire 4.4.13 |
| 12.x | 5.x | 4.x | Passed | Laravel 12.78.0, Filament 5.12.7, Livewire 4.4.13 |
| 12.x | 4.x | 3.x | Passed | Laravel 12.78.0, Filament 4.17.7, Livewire 3.8.15 |
| 11.x | 4.x | 3.x | Passed with Composer policy override | Laravel 11.57.2, Filament 4.17.7, Livewire 3.8.15 |
| 11.x | 3.x | 3.x | Passed with Composer policy override | Laravel 11.57.2, Filament 3.3.62, Livewire 3.8.15 |

The two Laravel 11 resolutions required Composer's `--no-blocking` flag during this check because the current Composer advisory database blocks historical Laravel 11 versions. This flag was used only in the isolated verification projects. Production installations should use the latest patched release accepted by the application's security policy and should run `composer audit`.

The package's current constraints are intentionally broad enough for Filament 4 and 5 and Laravel 11 through 13:

```json
{
    "php": "^8.3",
    "filament/filament": "^4.0 || ^5.0",
    "illuminate/support": "^11.28 || ^12.0 || ^13.0",
    "livewire/livewire": "^3.6 || ^4.0"
}
```

Composer resolution proves dependency satisfiability. It does not prove that every browser feature or every Filament minor release renders identically. The package uses public form component methods and a version-neutral data attribute integration. The CI matrix exercises one combination for each supported Laravel and Filament pairing.

## PHP minimum for this release

PHP 8.3 is the minimum for this release. With PHP 8.2.37 and the normal Composer advisory policy, the Laravel 12 / Filament 4 job could not resolve dependencies. Filament Actions requires OpenSpout ^4.23. The [OpenSpout advisory](https://github.com/openspout/openspout/security/advisories/GHSA-84qc-g7hh-cwgg) covers versions through 4.33.0, and [4.33.1](https://github.com/openspout/openspout/blob/v4.33.1/composer.json) requires PHP 8.3 or newer. The release matrix uses PHP 8.3 for both Laravel 12 jobs and PHP 8.4 for Laravel 13. Composer security blocking remains in effect.

## Package test execution

The package suite was run on 28 December 2026 in isolated projects using the same source tree and generated English and Arabic model assets. Laravel 12 with Filament 4, Laravel 12 with Filament 5 and Laravel 13 with Filament 5 each passed 56 tests and 291 assertions. Local CI uses PHP 8.3 for Laravel 12 and PHP 8.4 for Laravel 13. The passing cases covered provider and plugin registration, field macros, safe-field exclusions, configuration precedence, asset and model commands, checksum validation, language selection, and path traversal protection. Run `composer verify -- --matrix` to repeat these checks for Laravel 12 with Filament 4 and 5 and Laravel 13 with Filament 5.

## Filament 3 note

Filament 3 can resolve with Laravel 11 and Livewire 3, as shown above. The package does not currently claim Filament 3 support because the service provider, plugin registration, and form schema APIs have not been run through the package test suite on Filament 3. Add a Filament 3 adapter or a dedicated major-version branch after those tests are added. Users on Filament 3 should not infer support from Composer satisfiability alone.

## Runtime assumptions

The browser engine requires a secure context, `getUserMedia`, `AudioWorklet`, WebAssembly, `CacheStorage` for persistence, and a browser page that the host application can serve while disconnected. Audio is converted to mono 16 kHz Float32 PCM before it crosses the worker boundary. The single-threaded WASM build avoids a COOP/COEP requirement. Browser support remains subject to the matrix in `docs/browser-support.md`.
