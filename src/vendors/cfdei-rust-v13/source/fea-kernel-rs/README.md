# fea-kernel-rs (v0.2.0)

Production-grade Rust FEA kernel compiled to WebAssembly (`wasm32-unknown-unknown` + SIMD128 + Rayon threads) using `faer` supernodal sparse Cholesky with AMD fill-reducing ordering.

## Capabilities
- **Linear Static Elasticity (`solver.rs`)**: `Tet4` & Gmsh-ordered `Tet10`, parallel Rayon assembly, `faer` AMD supernodal Cholesky, exact SO(3) local-CSYS sliding/cylindrical supports, consistent 6-point Dunavant `Tri3`/`Tri6` surface loads & foundations, 4-point Gauss stress extrapolation, 6-component Cauchy tensor, principal stresses, Tresca, Von Mises, stress discontinuity error, and global force + moment equilibrium audits.
- **Modal Analysis (`modal.rs`)**: Exact 4x3x3 Duffy Gauss-Legendre consistent mass matrix, shift-invert subspace iteration, mass-normalized mode shapes, and directional effective modal mass ratios.
- **Steady-State Thermal & Thermo-Mechanical Coupling (`thermal.rs`, `elements.rs`)**: 3D heat conduction, consistent `Tri3`/`Tri6` convection & heat flux, energy balance audit, and one-way thermal strain/stress coupling into static structural analysis.
- **Volumetric Post-Processing (`post.rs`)**: Watertight solid tetrahedral plane slicing (8-subtet `Tet10` partition) and ASME Section VIII Div. 2 component-wise stress linearization (membrane, bending, peak).

## Build & Verify
```bash
# 1. Native verification suite (10 analytical & patch tests)
cargo test --release

# 2. Multithreaded WASM build (COOP/COEP required in browser)
wasm-pack build --release --target web \
  --out-dir ../../packages/solver-fea/src/wasm-pkg \
  -- --features wasm-threads -Z build-std=panic_abort,std

# 3. Single-threaded WASM fallback build
wasm-pack build --release --target web \
  --out-dir ../../packages/solver-fea/src/wasm-pkg-seq \
  -- --features wasm
```
