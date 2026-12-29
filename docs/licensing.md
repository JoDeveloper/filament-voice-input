# Licensing and third-party software

This repository deliberately uses `GPL-3.0-or-later` for the complete
`jodeveloper/filament-voice-input` distribution. The distribution includes a
browser WebAssembly build of TinyASR and is designed to load the Arabic and English
models and their shared VAD asset. TinyASR identifies its library and models as GPL-3.0-or-later.
Silero VAD has its own MIT notice. We retain that notice alongside the GPL
terms for TinyASR's distribution.

This technical notice describes the release files. Before distributing the
package with a proprietary host application, have counsel review the way the
WASM module, model, and corresponding source are conveyed. Internal use also
needs an organisation-specific review if the application is later supplied to
another legal entity or user.

## License of this package

Original PHP, TypeScript, Blade, CSS, Rust integration glue, build scripts, and
documentation in this repository are copyright JoDeveloper and contributors
and are licensed under the GNU General Public License, version 3 or any later
version, as stated in [`LICENSE`](../LICENSE). A copy of the license is shipped
with every source distribution.

The package does not grant a separate permissive license for a combined build
that embeds or conveys TinyASR. The GPL notice and corresponding-source offer
must remain with a distributed build.

## Pinned TinyASR source

The integration is pinned to the following upstream commit. Do not silently
replace it with the moving `main` branch.

| Item | Value |
| --- | --- |
| Project | [dkaraush/tinyasr](https://github.com/dkaraush/tinyasr) |
| Revision | `39021c5372df3d311c9968583c60331e03ab097b` |
| License | GNU GPL v3 or later |
| Source archive | `https://github.com/dkaraush/tinyasr/archive/39021c5372df3d311c9968583c60331e03ab097b.tar.gz` |
| License file at revision | `https://raw.githubusercontent.com/dkaraush/tinyasr/39021c5372df3d311c9968583c60331e03ab097b/LICENSE` |
| WebAssembly build recipe | `https://raw.githubusercontent.com/dkaraush/tinyasr/39021c5372df3d311c9968583c60331e03ab097b/web/build.sh` |

The [pinned upstream README](https://github.com/dkaraush/tinyasr/blob/39021c5372df3d311c9968583c60331e03ab097b/README.md#license) identifies the library and the files under `models/`
as GPL-3.0-or-later. Its `Cargo.toml` declares the same SPDX expression and
the repository includes the complete GPL text. The JavaScript page and Rust
WASM wrapper are source code from that same pinned revision when they are
included in a release.

## Runtime assets

The package excludes speech models and VAD from the Composer archive.
An administrator installs or serves assets explicitly. The following manifest
records the files used during discovery and their SHA-256 checksums. The values
are checksums of the compressed bytes downloaded from the pinned GitHub raw
URLs. A deployment that obtains files from another mirror must verify the same
bytes before activating them.

| Asset | Upstream path | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| Arabic recognizer | `models/ar.tzf.gz` | 31,288,207 | `5fe1ead077de58c3ad899b9ca8f25bf64797872ca8f8a380d41a8ed927e8cbb4` |
| English recognizer | `models/en-ru-uk.tzf.gz` | 33,400,935 | `5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53` |
| TinyLID | `models/tinylid.bin.gz` | 3,878,012 | `3c5a84e8ef21c8245f07a9fe1f3ea2c0bf1366b2a2db7ecc26668d491ecf8e79` |
| Silero VAD | `models/silero_vad.onnx.gz` | 1,936,861 | `4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13` |
| TinyASR single-thread WASM | `web/tinyasr.wasm` | 885,977 | `feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7` |
| TinyASR relaxed SIMD with the [local GPL patch](../third_party/tinyasr-streaming.patch) | `dist/tinyasr-relaxed.wasm` | 874,402 | `59f9c0d0d0231f232d64e9db55cb5eb927b66f96d487f736dc3d13cebc86191d` |

After decompression, the Arabic model is 47,732,701 bytes, the English model is 38,257,705 bytes, TinyLID is 4,443,098 bytes and the VAD is 2,204,103 bytes. These figures are recorded to make storage
planning explicit. They are not a promise that every future model release has
the same size.

The Hugging Face model repository has its own revision metadata. The Arabic
model was also observed there at revision
`7a22af6ecb5b28aab96afb92be6b528b079a4d7d` and is marked GPL-3.0. The package
must verify the selected file against the configured manifest, rather than
assuming that a repository's latest file is equivalent.

## Silero VAD

TinyASR embeds the Silero VAD ONNX model in its model set and documents it as
MIT-licensed. The upstream project is [snakers4/silero-vad](https://github.com/snakers4/silero-vad)
and its [license file](https://github.com/snakers4/silero-vad/blob/master/LICENSE)
is the authoritative notice. When the VAD bytes are redistributed, retain the
MIT copyright and permission text in [`licenses/SILERO-VAD-MIT.txt`](../licenses/SILERO-VAD-MIT.txt).

The VAD model's exact upstream provenance is not represented by an independent
version field in the TinyASR file name. Keep the TinyASR revision and checksum
above together with the asset. If a deployment swaps VAD versions, it must
record the new upstream commit, checksum, and license review.

## Training data and model provenance

The TinyASR model card states that models were trained primarily on YODAS v3,
an ESPnet corpus released under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
See the [YODAS v3 dataset card](https://huggingface.co/datasets/espnet/yodas3)
for source-level attribution and limitations. The model's GPL notice does not
erase attribution or other terms that may attach to individual training-data
sources. This package does not redistribute YODAS recordings or transcripts.

The upstream model card also credits kotib.ai for collaboration on the Uzbek
model. That attribution does not describe the Arabic model, but the upstream
notice should remain intact if the complete TinyASR source or model repository
is mirrored.

## Corresponding source for a release

The source distribution contains the [Rust source snapshot](../third_party/tinyasr-source.tar.gz), [build script](../scripts/build-wasm.sh), [TypeScript source](../resources/js) and [frontend build](../scripts/build.mjs) alongside the prebuilt assets. The [rebuild report](wasm.md) distinguishes the upstream binary from the independent build.

For each release that conveys a compiled or minified engine, review the definition of corresponding source in GPL section 1 and the distribution options in section 6. Retain the following materials.

* this package source at the release tag;
* the pinned TinyASR Rust source and `Cargo.toml`;
* the pinned `web/wasm/src/lib.rs` wrapper;
* the exact `web/build.sh` and toolchain information used to build WASM;
* the model and asset manifest with checksums;
* any local patches applied to TinyASR;
* the complete license and third-party notices.

The release process must not describe a prebuilt `dist/*.wasm` as an
independently permissive artifact. A browser receiving it is receiving a copy
of GPL-covered code. Dynamic model download, a separate CDN, or a private
network does not by itself remove GPL obligations.

If source is offered by URL, keep the offer available for the period required
by the applicable GPL terms and make sure the URL is included in the same
distribution channel as the binary. For air-gapped delivery, include a source
archive with the deployment bundle.

## Host application considerations

The package is a plugin for a Laravel/Filament host. The host application and
its original code may have a separate license, but combining it with the
package's runtime assets can create obligations that depend on how the work is
linked, conveyed, and modified. This repository does not provide a legal
opinion on whether a particular Nakhla deployment is a combined work or how a
customer's distribution model is classified.

Before distributing a proprietary host or the separately acquired model, ask counsel to review the following questions.

1. Whether the host application may convey the GPL-covered WASM and model.
2. Whether the application must provide complete corresponding source or an
   offer for it to its recipients.
3. Whether removing the prebuilt WASM and requiring an administrator to build
   it changes the distribution analysis for the intended deployment.
4. Which notices and attribution must be shown in the application's legal or
   about screen.
5. Whether an enterprise's internal access, contractors, or managed hosting
   count as conveyance under the relevant facts and jurisdiction.

## Dependency policy

Do not add a speech engine, cloud API, telemetry SDK, or model from another
source without a license review. New runtime assets must have a recorded SPDX
identifier, source URL, pinned version or commit, checksum, and corresponding
notice in `THIRD_PARTY_NOTICES.md`.


## Scope of the included source

The source archive in `third_party` contains the upstream code used to rebuild the single-threaded Rust runtime. Its file list and checksum are in [the notices](../THIRD_PARTY_NOTICES.md). The code for the browser adapter, audio pipeline, worker and UI ships as TypeScript. The quantized Arabic model includes its token vocabulary. There is no separate downloadable tokenizer or third-party JavaScript recognition SDK. Installation obtains the pinned compressed files separately. The archive does not contain training data, a complete model-training pipeline or evidence that the model can be retrained identically.

Before deploying to customers or making the browser bundle available, review [the actual GPL text](../LICENSE), especially sections 1 and 6, including the method of providing corresponding source. Resolve the model-source question, Silero notice, upstream compiler provenance, the distinction between the repository's GPL-3.0-or-later and the model card's GPL-3.0 label, and the host's licensing terms with the organization. These checks are outstanding. No legal clearance is asserted.
