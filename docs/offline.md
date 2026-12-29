# Offline assets

Voice input has two separate offline concerns. TinyASR recognition can run
without a network after the WASM runtime, worker, selected model and Silero VAD
files are in browser Cache Storage. The Laravel page, Livewire requests,
authentication and form submission still belong to the host application's
online/offline architecture.

## Switching languages

Choose a model in diagnostics to install, check or remove it. Arabic profiles share `ar`. English locales share `en`. Cache keys include the model ID and version. Arabic-only settings load the Arabic bundle; English-only settings load English. When built-in TinyASR is configured for both Arabic and English, it uses both verified bundles for bilingual dictation. If one requested bundle is unavailable but the other loads, recognition continues with the available language and cannot recognize the missing one. If neither loads, recording cannot start. Prepare both required models while online for mixed-language recognition.

## Updating a cached deployment

After an upgrade, open the panel online once and let it finish preparing the updated runtime. The previous worker cannot run against the new manifest offline. For the same complete model revision, the loader rechecks each file against the current SHA-256 and downloads only changed, missing or corrupt entries. For example, a relaxed-SIMD installation moving from alpha.1 to alpha.2 needs the new worker and WASM but can reuse both model files. A previously verified portable installation keeps its portable binary. A forced refresh fetches all entries.

## Installation and readiness

The package passes a same-origin `baseUrl` and a pinned build manifest from the installed package to
`ModelManager`. `load('ar', { cache: true, onProgress })` downloads the runtime
assets and the compressed model files on the first explicit user action. Every
response is streamed, bounded by its manifest size, and checked with SHA-256
before it is used. The model (`ar.tzf.gz` or `en-ru-uk.tzf.gz`) and `silero_vad.onnx.gz`
remain compressed in the cache because the TinyASR worker performs the
decompression step.

The cache name includes the model ID and pinned revision. A temporary cache is
filled first. The final cache's completion marker is written only after every
asset has been verified. A reload therefore sees `ready` only when all entries
and their hashes are valid. An interrupted or modified cache reports
`corrupted` or `missing`, and the next install leaves the old complete cache in
place until the new download is complete. Older revision caches report
`outdated`. Once the replacement is verified, cleanup targets older versions of
the same model. A failed upgrade keeps the existing verified version.

Compatible requests in one tab share a transfer. Each caller can cancel its own
request and receive progress independently. The last cancellation stops the
underlying transfer. Requests that bypass the cache and forced refreshes run
separately from normal cached loads.

```ts
// Source integration within a custom TypeScript bundle
import { OfflineAssetManager } from './resources/js/offline/OfflineAssetManager'
const manager = new OfflineAssetManager({
    baseUrl: '/vendor/filament-voice-input/',
    manifest,
    language: 'ar',
})

const state = await manager.status('ar')
if (state.status !== 'ready') {
    await manager.install('ar', {
        signal: controller.signal,
        onProgress: (loaded, total) => renderProgress(loaded, total),
    })
}
```

`check()` is read-only and never downloads a model. It reports one of
`ready`, `missing`, `corrupted`, `outdated` and `unsupported`. `unsupported`
means Cache Storage or SubtleCrypto is unavailable. Recognition can still be
started with `cache: false` for the current page if the network is available.

`remove('ar')` removes that revision's browser cache. `clear()` removes only
the package's versioned caches. No service worker is registered and no global
cache is claimed, avoiding conflicts with a host PWA.

## Browser upgrades and preload

New installations fetch one WASM file, one worker, one worklet, the selected model and the voice activity detector concurrently. A browser supporting relaxed SIMD can select the faster WASM. Existing verified portable caches remain available offline after a browser upgrade. An explicit refresh can switch the binary. Both variants have their own byte length and digest. The package shows an error if a selected file fails verification.

The optional preload setting can start a verified worker while the form is open. A worker can retain the loaded model until idle expiry. The first recording still needs an explicit user action. [Performance trade-offs](performance.md) include memory use and guidance on leaving preload off.

## Security and deployment

All installations require same-origin assets and
the browser request uses `credentials: same-origin` and `cache: no-store` for
fresh downloads. A deployment should publish the manifest, WASM and worker
assets under the application origin and serve them over HTTPS. The default is lazy loading. An administrator can opt into preloading. Audio is sent to the worker as
memory buffers and is not written to Cache Storage, localStorage or a server.

The cache is persistent only as far as the browser permits. A browser may evict
it, so the diagnostics UI must display the current `check()` result and offer a
reinstall action. Existing application network state is intentionally not
changed when the browser is disconnected.

## Connectivity and recovery

With a verified cache, reopen the host page while connected and then disconnect. On an already open page the worker and AudioWorklet can be reconstructed entirely from cache. The main JavaScript and CSS are part of the served page. There is no host application shell or offline route cache here. The diagnostics panel reads and verifies cached bytes to report readiness without downloading a model. The built-in download and retry actions explicitly fetch a fresh copy. A low-storage preflight allows room for temporary and final entries. Browser quota estimates can change during a write.

While `navigator.onLine` reports offline, an inline transcript stays in memory and cannot be inserted into the Livewire-bound field. Copy, edit or cancel it, then reconnect and insert it yourself. Network status is a browser hint, so a reachable LAN with an unavailable Laravel server can still cause a host request to fail. The package offers no durable draft queue. Copy important text before navigating or closing the page. In privacy mode the worker is released when the inline draft closes. Cached assets remain until removal or eviction.

Diagnostics can remove the selected bundle or clear its cache, including earlier verified versions owned by this application. Other languages stay cached. The programmatic `clear()` method without a language clears all voice caches in the namespace. Other tabs can still hold a running model in memory until they release it. Avoid sharing the same cache namespace with unrelated applications on one origin.
