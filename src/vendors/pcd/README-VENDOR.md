# Vendored: PipeComponentData (PCD)

Read-only copy of https://github.com/reallakshman19/PipeComponentData at commit
`0994a4dacd0e7671578526df9231e9fe95354420` (local upstream precision branch based on main after PR #37), keeping upstream paths.
The refresh includes opt-in linear member equilibrium and cumulative LFEA MEC-21 Bourdon pressure-opening on declared elbow arcs; this is not an untracked local patch. This candidate has not been published to GitHub.
PR #37 moved `fromFrameMemberEnd` to `engine/equipment/memberEndWrench.js`, so `wrench3d.js` (used by
the nozzle shim, `src/core/solvers/equipment/equipmentLoads.js`) no longer pulls the flexibility
recovery into the start chunk.

- **Scope:** every file that `src/index.js`, `src/engine/index.js` and
  `src/validation/index.js` import (201 files), plus three catalog files for the flange check
  (S8a): `data/normalized/gaskets-expanded.json` (B16.20 spiral wound and RTJ, B16.21 flat
  ring), `flanges.json` (B16.5 raised-face diameters) and `flanges-rtj-expanded.json` (ring
  numbers). They load only in the worker, through `pcdApi.loadPcdFlangeCatalog()`. The host
  supplies the pipe and component rows (`assets.pipeRows`, `componentRows`).
- **One gate:** only `src/core/pcd/pcdApi.js` imports from this folder; the rest of the app
  (the data importers, and 3D Calc from S3) imports from the gate.
- **Read-only.** Fixes go upstream first, then re-vendor. No local patches.
- **Integrity:** `VENDOR-MANIFEST.json` (LF sha256 per file + tree hash), checked by
  `scripts/vendor-check.mjs` (`npm run check:pcd`).
- **Independent checks:** `tests/pcd-hand-cases.test.js` (closed-form beam cases).

## Re-vendor

1. In a fresh PCD clone at the new commit, list the import closure of the three entry files.
2. Replace `src/` here with those files, LF line ends; copy the three `data/normalized` files again.
3. `node scripts/vendor-manifest.mjs src/vendors/pcd reallakshman19/PipeComponentData <commit>`
4. `npm run check:pcd` and `node --test tests/pcd-hand-cases.test.js`.

## PCD traps the host must guard (found 2026-12-10)

- Temperatures are °F.
- There is no default density, so weight is 0 and the result is PARTIAL.
- An ELBOW without `meta.arc` is solved as a chord and still reported CALCULATED.
- A per-direction restraint overrides the ANCHOR preset, so set rx/ry/rz too.
- PARTIAL is common and is not a failure.
