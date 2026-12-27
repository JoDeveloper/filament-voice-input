#!/usr/bin/env bash

# Rebuild the single-threaded TinyASR browser binary from the exact source
# revision used by this package. The script deliberately writes to .work and
# does not replace dist/tinyasr.wasm.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SOURCE_DIR="${TINYASR_SOURCE_DIR:-${ROOT_DIR}/.work/tinyasr}"
BUILD_DIR="${TINYASR_BUILD_DIR:-${ROOT_DIR}/.work/tinyasr-build}"
OUTPUT_PATH="${TINYASR_WASM_OUTPUT:-${BUILD_DIR}/tinyasr.wasm}"
TOOLCHAIN="${TINYASR_RUST_TOOLCHAIN:-nightly-2026-11-02}"
REVISION="39021c5372df3d311c9968583c60331e03ab097b"

if [[ -n "${TINYASR_SOURCE_DIR:-}" ]]; then
    actual_revision="$(git -C "${SOURCE_DIR}" rev-parse HEAD)"
    if [[ "${actual_revision}" != "${REVISION}" ]]; then
        printf 'TinyASR checkout is %s, expected %s.\n' "${actual_revision}" "${REVISION}" >&2
        exit 2
    fi
else
    archive="${ROOT_DIR}/third_party/tinyasr-source.tar.gz"
    digest="321034d3e75f1386c07bc94db9fdb506514820cc23d83467b587806708b94336"
    printf '%s  %s\n' "$digest" "$archive" | shasum -a 256 --check
    mkdir -p "${BUILD_DIR}"
    SOURCE_DIR="$(mktemp -d "${BUILD_DIR}/source.XXXXXXXX")"
    tar -xzf "$archive" -C "${SOURCE_DIR}"
fi

if ! rustup run "${TOOLCHAIN}" rustc --version >/dev/null 2>&1; then
    printf 'Rust toolchain %s is not installed.\n' "${TOOLCHAIN}" >&2
    printf 'Install it with rustup toolchain install %s.\n' "${TOOLCHAIN}" >&2
    exit 2
fi

if ! rustup target list --installed --toolchain "${TOOLCHAIN}" | grep -Fxq 'wasm32-unknown-unknown'; then
    printf 'Rust target wasm32-unknown-unknown is not installed for %s.\n' "${TOOLCHAIN}" >&2
    printf 'Install it with rustup target add wasm32-unknown-unknown --toolchain %s.\n' "${TOOLCHAIN}" >&2
    exit 2
fi

mkdir -p "${BUILD_DIR}"

# trim-paths keeps local checkout paths out of the resulting binary. The
# release flags mirror upstream web/build.sh for its one-thread build.
(
    cd "${SOURCE_DIR}/web/wasm"
    CARGO_PROFILE_RELEASE_TRIM_PATHS=all \
        RUSTFLAGS='-C target-feature=+simd128' \
        cargo "+${TOOLCHAIN}" build \
        --release \
        --target wasm32-unknown-unknown \
        --target-dir "${BUILD_DIR}/cargo"
)

BUILT_PATH="${BUILD_DIR}/cargo/wasm32-unknown-unknown/release/tinyasr_web.wasm"
if [[ ! -s "${BUILT_PATH}" ]]; then
    printf 'Cargo completed without producing %s\n' "${BUILT_PATH}" >&2
    exit 1
fi

cp "${BUILT_PATH}" "${OUTPUT_PATH}"
printf 'Built %s\n' "${OUTPUT_PATH}"
shasum -a 256 "${OUTPUT_PATH}"

if [[ "${TINYASR_COMPARE_SHIPPED:-0}" == '1' ]]; then
    SHIPPED_PATH="${ROOT_DIR}/dist/tinyasr.wasm"
    if [[ ! -f "${SHIPPED_PATH}" ]]; then
        printf 'Shipped binary not found at %s\n' "${SHIPPED_PATH}" >&2
        exit 1
    fi
    if cmp -s "${OUTPUT_PATH}" "${SHIPPED_PATH}"; then
        printf 'The rebuilt binary is byte-identical to dist/tinyasr.wasm.\n'
    else
        printf 'The rebuilt binary is not byte-identical to dist/tinyasr.wasm.\n' >&2
        printf 'Built:   '; shasum -a 256 "${OUTPUT_PATH}"
        printf 'Shipped: '; shasum -a 256 "${SHIPPED_PATH}"
    fi
fi
