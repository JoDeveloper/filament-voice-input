# Third-party notices

This file applies to a release of `jodeveloper/filament-voice-input` that
contains or downloads the pinned TinyASR assets. Keep it with source archives,
Composer distributions, and enterprise deployment bundles.

## TinyASR

* Project: [dkaraush/tinyasr](https://github.com/dkaraush/tinyasr)
* Revision: `39021c5372df3d311c9968583c60331e03ab097b`
* License: GNU General Public License v3 or later
* Source archive: `https://github.com/dkaraush/tinyasr/archive/39021c5372df3d311c9968583c60331e03ab097b.tar.gz`
* License text at the pinned revision: `https://raw.githubusercontent.com/dkaraush/tinyasr/39021c5372df3d311c9968583c60331e03ab097b/LICENSE`

TinyASR includes the Rust recognition library, C headers, browser WebAssembly
wrapper, and the quantized model files under its `models/` directory. TinyASR's
upstream `Cargo.toml` and repository license identify these files as
`GPL-3.0-or-later`. The complete license text is copied into the upstream
source archive and must remain available with a conveyed build. This project
does not replace it with a permissive license.

## Pinned runtime files

| File | Upstream path | License | SHA-256 |
| --- | --- | --- | --- |
| Arabic model (installed separately) | `models/ar.tzf.gz` | GPL-3.0-or-later per the pinned GitHub README. The model card uses GPL-3.0. | `5fe1ead077de58c3ad899b9ca8f25bf64797872ca8f8a380d41a8ed927e8cbb4` |
| English model (installed separately) | `models/en-ru-uk.tzf.gz` | GPL-3.0-or-later per the [pinned README](https://github.com/dkaraush/tinyasr/blob/39021c5372df3d311c9968583c60331e03ab097b/README.md#license) | `5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53` |
| Language identification model (installed with English bundle) | `models/tinylid.bin.gz` | GPL-3.0-or-later per the [pinned README](https://github.com/dkaraush/tinyasr/blob/39021c5372df3d311c9968583c60331e03ab097b/README.md#license) | `3c5a84e8ef21c8245f07a9fe1f3ea2c0bf1366b2a2db7ecc26668d491ecf8e79` |
| VAD model | `models/silero_vad.onnx.gz` | MIT, per TinyASR and Silero notices | `4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13` |
| Single-thread WASM | `web/tinyasr.wasm` | GPL-3.0-or-later | `feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7` |
| Relaxed-SIMD WASM (optional sibling) | `dist/tinyasr-relaxed.wasm` | GPL-3.0-or-later | `59f9c0d0d0231f232d64e9db55cb5eb927b66f96d487f736dc3d13cebc86191d` |

The checksums cover compressed model bytes as downloaded from the pinned raw
GitHub URLs. A deployment must verify the bytes before activation. The package
may host them locally, but local hosting does not alter the upstream license.

The regular WASM file is the portable fallback. The relaxed-SIMD sibling is
served only after browser feature detection accepts relaxed SIMD. Both files
use the same pinned TinyASR source and model files. The package maintainers modified the relaxed variant on 2026-12-28. Its [GPL source patch](third_party/tinyasr-streaming.patch) changes live revision timing, reserves beam search for final passes and skips unused decoding at Stop. Distribute the patch along with the pinned archive and [build helper](scripts/build-wasm.sh). A
runtime that cannot validate relaxed SIMD must continue with the regular file.

The source ZIP and Composer package contain no trained model weights. The
[TinyASR README](https://github.com/dkaraush/tinyasr/blob/39021c5372df3d311c9968583c60331e03ab097b/README.md#license)
and the [Hugging Face model card](https://huggingface.co/TelegramMessenger/TinyASR/tree/7a22af6ecb5b28aab96afb92be6b528b079a4d7d)
use different GPL version labels. Keep both notices and review the terms
applicable to the exact files before serving or redistributing models.

## Silero VAD

Silero VAD is the voice activity detector used by TinyASR. Upstream describes
it as MIT-licensed. The copyright and permission notice is reproduced in
[`licenses/SILERO-VAD-MIT.txt`](licenses/SILERO-VAD-MIT.txt).

* Project: [snakers4/silero-vad](https://github.com/snakers4/silero-vad)
* License: MIT
* License source: `https://github.com/snakers4/silero-vad/blob/master/LICENSE`

The TinyASR asset is a pinned byte file. If it is replaced, record the Silero
commit and checksum in this notice before release.

## YODAS v3 provenance

The TinyASR model card says its models were trained primarily on YODAS v3,
which is released under CC BY 3.0. This package does not redistribute YODAS
audio or transcripts. Preserve this attribution when referring to the upstream
model or mirroring its model card.

* Dataset: [ESPnet YODAS v3](https://huggingface.co/datasets/espnet/yodas3)
* License: [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
* Upstream model card: [TelegramMessenger/TinyASR](https://huggingface.co/TelegramMessenger/TinyASR)

YODAS contains source-level attribution and licensing metadata. The dataset's
license is not a blanket license for every original recording on the internet.

## Other code

The package's PHP, TypeScript, Blade, CSS, tests, and documentation are covered
by this repository's GPL-3.0-or-later license unless a file carries a more
specific notice. Standard browser APIs and Laravel/Filament dependencies are
provided by the host application and are not bundled as third-party runtime
code by this package.

## Corresponding source

For GPL-covered WASM or model files, corresponding source includes the pinned
TinyASR source, this package source, the WASM wrapper and build scripts, the
asset manifest and checksums, and any patches needed to reproduce the build.
See [`docs/licensing.md`](docs/licensing.md) for the release checklist and
legal-review questions.

## Included source, fonts and test recording

The [bundled source archive](third_party/tinyasr-source.tar.gz) contains the unmodified TinyASR Rust crate, C headers, GPL text, README, web WASM crate and web build script. It was exported from the pin above using `git archive`. Its SHA-256 is `321034d3e75f1386c07bc94db9fdb506514820cc23d83467b587806708b94336`. It contains no model weights. [Rebuild instructions](docs/wasm.md) record the portable and optional relaxed-SIMD build flags, checksums and fallback behavior.

The demo includes the Arabic subset of IBM Plex Sans Arabic, weights 400, 600 and 700, via [Fontsource 5.2.9](https://www.npmjs.com/package/@fontsource/ibm-plex-sans-arabic/v/5.2.9). Copyright 2019 IBM Corp. Distributed under the [SIL Open Font License 1.1](examples/demo/public/arabic/OFL.txt). These fonts stay in the demo.

English test WAV files are CC0 Lingua Libre recordings by Soundguys and StalJosA, converted to mono 16 kHz PCM. The [audio notice](tests/Fixtures/audio/NOTICE.md) includes the original sources and checksums.

The two Arabic test WAV files are the [Lingua Libre pronunciation by Shahjina](https://commons.wikimedia.org/wiki/File:LL-Q13955_%28ara%29-Shahjina-%D8%A7%D9%84%D9%85%D9%8A%D8%B3.wav) and its mono 16 kHz conversion. See the [audio notice](tests/Fixtures/audio/NOTICE.md), [hashes](tests/Fixtures/arabic-benchmark.json) and [CC0 1.0 dedication](https://creativecommons.org/publicdomain/zero/1.0/). The benchmark script uses an installed system voice only during local testing. No synthesis engine or synthesized clips are bundled.
