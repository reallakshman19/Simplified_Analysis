# Standalone V1.3 cold mechanical reference

Pinned source: reallakshman19/CFDEI_Analysis commit
`43b294b6f68701d4a57ef3a4f8a3b1e90f971440` / tree
`cb3cc874047f5a7ca6295c69d5861fba855f4ee8`, draft #4. Exact single-thread
`fea_kernel_rs_bg.wasm` SHA-256
`46feb9e3b564079a07b7225fc2e1b5e36e393c38541b4401518b9911ce239a4f`.
Exact generated JS glue is retained. The committed JavaScript adapter closure
is mechanically stripped from the included upstream TypeScript using Node
24's `stripTypeScriptTypes` (mode strip), with relative .js imports and the
sole core-contracts runtime index import narrowed to its exact module; trailing spaces left by type stripping are removed.
See manifest.json for per-file source and generated digests.

The Rust crate and generated package upstream declare GPL-3.0-or-later;
the GPL text is included. The exact corresponding Rust source and Cargo.lock,
and TypeScript closure and contracts, are included under source/. This reuse
was authorized by the repository owner. No claim is made that unrelated
PipingTools code is re-licensed. Locked third-party dependency packages retain
their respective licenses. No approval to deploy or release is inferred.

Optional source rebuild (not a runtime/CI dependency): Rust toolchain
1.101.0, wasm-bindgen 0.2.131, wasm32-unknown-unknown, +simd128, feature wasm,
release/locked. Run ./rebuild-wasm.sh in this folder. It writes only to a
fresh local build directory; compare SHA-256 before adopting new bytes.
The shipped browser verifies the binary against the pinned expected digest
before initialization. No CFDEI checkout, sibling checkout, CDN or remote
service is used at runtime. The existing app backend remains default.

This reference is only W/W+H, exact cold mechanical and diagnostic nominal
stress; no code assessment, operating thermal/pressure qualification or
engineering release. Prior-source replay is not an analysis of a current
unrepaired drawing and cannot paint results on it.
