# TinyASR WebAssembly provenance and independent rebuild check

The package ships the single-threaded TinyASR browser binary at
`dist/tinyasr.wasm`. It is a prebuilt upstream artifact with this SHA-256:

```
feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7
```

The artifact comes from the TinyASR web build at commit
`39021c5372df3d311c9968583c60331e03ab097b` and is distributed under the
upstream GPL-3.0-or-later license. The package does not bundle trained model
files. Model downloads are pinned in `resources/models.json` and verified by
SHA-256 before browser use.

The package also has an optional relaxed-SIMD sibling at
`dist/tinyasr-relaxed.wasm`. It is built from the same pinned source revision
with the [streaming patch](../third_party/tinyasr-streaming.patch) and `+simd128,+relaxed-simd`, is 874,402 bytes, and has this SHA-256:

```
59f9c0d0d0231f232d64e9db55cb5eb927b66f96d487f736dc3d13cebc86191d
```

The regular `tinyasr.wasm` remains the portable fallback. The browser worker
may use the relaxed artifact only after `WebAssembly.validate()` accepts it.
Feature detection keeps browsers without relaxed-SIMD support on the regular
artifact and does not change the recognition engine or model selection.

## Rebuilding

The reproducible build helper uses the upstream `web/wasm` Cargo project and
the single-threaded SIMD128 settings from upstream `web/build.sh`.

1. Use the included `third_party/tinyasr-source.tar.gz`. The script verifies its SHA-256 before extracting it. Alternatively set `TINYASR_SOURCE_DIR` to a Git checkout at the pinned revision.
2. Install Rust `nightly-2026-11-02` and its wasm target.
3. Run:

```sh
rustup toolchain install nightly-2026-11-02
rustup target add wasm32-unknown-unknown --toolchain nightly-2026-11-02
scripts/build-wasm.sh
```

The output is written to `.work/tinyasr-build/tinyasr.wasm` by default. Set
`TINYASR_WASM_OUTPUT` to choose another output path. The script validates the
checkout before compiling and never overwrites `dist/tinyasr.wasm`.

Build the optional relaxed sibling in its own directory with:

```sh
TINYASR_WASM_VARIANT=relaxed scripts/build-wasm.sh
```

This writes `.work/tinyasr-build-relaxed/tinyasr.wasm` when
`TINYASR_BUILD_DIR` is unset. The standard build continues to use
`.work/tinyasr-build`, so an opt-in relaxed build cannot replace its portable
fallback. To compare an explicitly built relaxed artifact with the shipped
file, use `TINYASR_COMPARE_SHIPPED=1` with the same variant.

The release build uses `CARGO_PROFILE_RELEASE_TRIM_PATHS=all`,
`-C target-feature=+simd128`, LTO, one code-generation unit and aborting panic
behavior from the upstream manifests. Repeating the build with the same
source, Rust toolchain, target and host produced the same SHA-256 in the
maintainer's verification run:

```
dd619946ca183a1401edcfc6b91788c839c5da1ffebba7c45f6b94bd04f9f692
```

That locally rebuilt artifact is deterministic for that environment but is
not byte-identical to the shipped upstream binary. The shipped binary was
created by upstream with an unrecorded compiler build. The difference does
not change the package's pinned runtime ABI. Run the optional comparison to
record both hashes without replacing either file:

```sh
TINYASR_COMPARE_SHIPPED=1 scripts/build-wasm.sh
```

The 2026-12-28 relaxed build applies the included patch with `patch` to a temporary source tree. On an active stream with a previous full hypothesis, it waits up to 1.28 seconds between scheduled full-context revisions instead of scheduling them every 320 ms. Compute time can increase both intervals. The first revision, the 320 ms streaming pass, pause triggers, and final full-context pass remain. Live revisions use greedy decoding. Final passes use the configured beam width.

At Stop, the final pass still reads all captured audio, including any partial frame. The patch removes a separate streaming pass that decoded a second of padding and discarded its output. Models without an end-of-turn head also skip a second decoding of the turn that could never return a punctuation decision.

For the relaxed variant, the target flag is
`-C target-feature=+simd128,+relaxed-simd`. Two clean builds produced the
relaxed checksum recorded above, and the result matched the shipped relaxed
artifact in release verification. Relaxed SIMD can have implementation-defined
floating-point behavior on supported runtimes, so retain the regular fallback
and verify representative transcripts before enabling it by default.

## Runtime smoke verification

The generated binary can be tested with the real Arabic model and the CC0
fixture already in this repository. `TINYASR_ASSET_DIR` must contain the
generated `tinyasr.wasm`, `ar.tzf.gz`, and `silero_vad.onnx.gz` files.

```sh
TINYASR_ASSET_DIR=/path/to/assets \
  node scripts/run-tinyasr.mjs tests/Fixtures/audio/arabic_cc0_almais_16khz.wav
```

The verified fixture produced `الميس.` from the local WASM runtime. This is a
smoke test of engine initialization, model loading and local decoding. It is
not an accuracy benchmark for Arabic dialects. The measured fixture result,
normalization rule and limitations are recorded in `docs/benchmarks.md`.

## Source availability

To reproduce the build in an air-gapped environment, provide the bundled source and the pinned Rust compiler and target. Keep the corresponding TinyASR source and license available wherever
the WASM artifact is distributed. See `THIRD_PARTY_NOTICES.md` and
`docs/licensing.md` for the package's GPL and model distribution notes.
