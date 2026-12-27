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
