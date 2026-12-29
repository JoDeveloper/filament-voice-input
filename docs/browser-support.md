# Browser checks

The test machine was an Apple M4 running macOS 27.4. Results describe specific test builds. No minimum browser version is inferred from an engine family.

| Browser | Result | Boundary |
| --- | --- | --- |
| Playwright Chromium 161.0.8219.4 | Passed | Real Filament demo with file-backed microphone, streaming, review, insertion, cache, disconnected recognition and permissions policy. Also passed isolated package CSP with injected Web Audio. |
| Playwright WebKit 27.2 | Passed | Real demo with a Web Audio media stream substituted for microphone input. The actual worklet, worker, WASM, review and insertion ran. |
| Playwright Firefox 162.0.1 | Passed | Arabic recognition, review and insertion using a Web Audio stream in an isolated test profile. |
| Chrome and Edge branded builds | Unverified | Test device selection, capture permission, policy, cache and worker behavior separately. |
| Safari on macOS and iOS | Unverified | WebKit coverage does not establish Safari permission, interruption, Web Audio resumption or storage behavior. |
| Huawei TLR-LX9, Android 12 | Partial | Physical phone using Huawei Browser over USB loopback. The real model, worker, recorded speech, Arabic labels, conversion and restore passed. Microphone capture and hardware interruptions were outside this test. |
| Pixel 7 and iPhone 13 browser profiles | Emulation passed | Touch, RTL, local recognition, language choice, number review, insertion and undo. See [the preview report](preview-0.1.2.md). |
| Physical iPhones and iPads | Unverified | Test Safari and microphone permissions on hardware before deployment. |

## What to check

The runtime needs a secure context, microphone access, AudioContext and AudioWorklet, Worker with blob URLs, WebAssembly SIMD128, SubtleCrypto, DecompressionStream, a modern JavaScript engine and accessible form controls. Cache Storage enables persistent offline assets. Test on HTTPS with a top-level document or an explicitly permitted frame. The [CSP guidance](../SECURITY.md) separates the package from the rest of the application.

1. Open the [demo](../examples/demo/README.md) and use the diagnostics component. Revoke permission and confirm manual typing remains available.
2. Accept microphone access, dictate one of the [Arabic fixtures](../tests/Fixtures/arabic-benchmark.json), pause and resume, stop, verify the device indicator ends and compare the preview with the final text.
3. Exercise cancellation, review edits, insertion at an RTL selection, undo, keyboard-only use, screen readers, zoom, light and dark modes, and narrow layouts.
4. Download and verify the cache. Reload while online, disconnect the network with the page open and repeat. Copy or edit before reconnecting. Confirm reconnect never triggers a submission.
5. Try a storage quota failure, backgrounding, device loss, long recordings and aggressive tab eviction on real mobile hardware. Log only timings and error codes.

Use `composer verify -- --engines` to install and test all three browser engines locally. The runner gives Firefox a dedicated home under `.work/firefox-test-home` on macOS to avoid interference from the user's personal profile.

After installing Playwright browsers and starting the demo on port 8137, run `node scripts/test-browser-engines.mjs chromium webkit firefox`. The script replaces microphone capture with the public recording to isolate recognition. Use `npm run browser` for the Chromium device pipeline. See [tests](../CONTRIBUTING.md).
