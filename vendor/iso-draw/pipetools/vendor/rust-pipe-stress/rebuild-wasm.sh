#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")" && pwd)"
toolchain=1.101.0
test "$(wasm-bindgen --version)" = "wasm-bindgen 0.2.131"
rustup target add wasm32-unknown-unknown --toolchain "$toolchain"
temp="$(mktemp -d)"
export CARGO_TARGET_DIR="$temp/target"
(cd "$root/source/crates/fea-kernel-rs" && RUSTFLAGS="-C target-feature=+simd128" cargo +"$toolchain" build --locked --release --target wasm32-unknown-unknown --features wasm)
wasm-bindgen --target web --out-dir "$temp/wasm-pkg-seq" "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/fea_kernel_rs.wasm"
sha256sum "$temp/wasm-pkg-seq/fea_kernel_rs_bg.wasm"
echo "Candidate files in $temp/wasm-pkg-seq; pinned artifact remains unchanged."
