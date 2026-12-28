# Compatibility matrix

The [v0.3.1 package tests](#package-test-execution) cover Laravel 12 and 13.
The table records checks in isolated projects using the package's existing constraints.

| Laravel | Filament | Livewire | Resolution | Resolved versions |
| --- | --- | --- | --- | --- |
| 13.x | 5.x | 4.x | Tests passed on PHP 8.4 | Laravel 13.49.0, Filament 5.12.7, Livewire 4.4.13 |
| 12.x | 5.x | 4.x | Tests passed on PHP 8.3 | Laravel 12.78.0, Filament 5.12.7, Livewire 4.4.13 |
| 12.x | 4.x | 3.x | Tests passed on PHP 8.3 | Laravel 12.78.0, Filament 4.17.7, Livewire 3.8.15 |
| 11.x | 5.x | 4.x | Metadata only, installation blocked | Laravel 11.57.2, Filament 5.12.7, Livewire 4.4.13 |
| 11.x | 4.x | 3.x | Metadata only, installation blocked | Laravel 11.57.2, Filament 4.17.7, Livewire 3.8.15 |

Composer's advisory policy blocked both Laravel 11 installations. A separate
metadata-only dry run with advisory blocking disabled resolved both sets of
constraints. No Laravel 11 packages were installed or executed. Keep advisory
checks enabled in deployments and run `composer audit`.

The package's current constraints are intentionally broad enough for Filament 4 and 5 and Laravel 11 through 13:

```json
{
    "php": "^8.3",
    "filament/filament": "^4.0 || ^5.0",
    "illuminate/support": "^11.28 || ^12.0 || ^13.0",
    "livewire/livewire": "^3.6 || ^4.0"
}
```

The matrix exercises representative framework releases. Browser coverage is
described in [browser support](browser-support.md).

## PHP minimum for this release

PHP 8.3 is the minimum for this release. With PHP 8.2.37 and the normal Composer advisory policy, the Laravel 12 / Filament 4 job could not resolve dependencies. Filament Actions requires OpenSpout ^4.23. The [OpenSpout advisory](https://github.com/openspout/openspout/security/advisories/GHSA-84qc-g7hh-cwgg) covers versions through 4.33.0, and [4.33.1](https://github.com/openspout/openspout/blob/v4.33.1/composer.json) requires PHP 8.3 or newer. The release matrix uses PHP 8.3 for both Laravel 12 jobs and PHP 8.4 for Laravel 13. Composer security blocking remains in effect.

## Package test execution

On 28 December 2026, the three Laravel 12 and 13 combinations each passed
63 package tests covering plugin registration, field safety and overrides,
asset publication, model commands, verification and language selection.
Run `composer verify -- --matrix` to repeat these checks. Filament 3 is
outside the package's supported versions.

## Runtime assumptions

The browser engine requires a secure context, `getUserMedia`, `AudioWorklet`, WebAssembly, `CacheStorage` for persistence, and a browser page that the host application can serve while disconnected. Audio is converted to mono 16 kHz Float32 PCM before it crosses the worker boundary. The single-threaded WASM build avoids a COOP/COEP requirement. Browser support remains subject to the matrix in `docs/browser-support.md`.
