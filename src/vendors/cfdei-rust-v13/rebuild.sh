#!/usr/bin/env bash
# Build locally from this repository only; a different hash is not a qualified update.
set -euo pipefail
root="$(cd "$(dirname "$0")" && pwd)"
toolchain="${RUST_TOOLCHAIN:-1.101.0}"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$(mktemp -d)}"
rustup target add wasm32-unknown-unknown --toolchain "$toolchain"
required="$(awk '/name = "wasm-bindgen"/ {getline;gsub(/"/,"",$3);print $3;exit}' "$root/source/fea-kernel-rs/Cargo.lock")"
test "$(wasm-bindgen --version)" = "wasm-bindgen $required"
(cd "$root/source/fea-kernel-rs"; RUSTFLAGS="-C target-feature=+simd128" cargo +"$toolchain" build --locked --release --target wasm32-unknown-unknown --features wasm)
out="$(mktemp -d)"
wasm-bindgen --target web --out-dir "$out" "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/fea_kernel_rs.wasm"
echo "Rebuilt output: $out (not substituted for the qualified artifact)"
sha256sum "$out/fea_kernel_rs_bg.wasm"
cmp "$out/fea_kernel_rs_bg.wasm" "$root/wasm-pkg-seq/fea_kernel_rs_bg.wasm"
