# Vendored: loadcalc-empirical-span

Copy of LOADCALC's continuous-span solver (`src/core/empirical-continuous-span/index.js`,
repo reallakshman19/LOADCALC, commit in `VENDOR-MANIFEST.json`).

- Methods: `THREE_MOMENT_LIFTOFF_V1` (Clapeyron three-moment, uniform EI, rigid pinned
  supports; a one-way support that would pull down is released) and
  `LEVER_OVERHANG_MOMENT_V1` (lever rule with end-span overhang moment).
- Units: chainage mm, force N, moment N·mm. Downward load is positive.
- **Read-only here.** Fixes go to LOADCALC first (with its tests in
  `tests/empirical-continuous-span.test.mjs`), then re-copy and refresh the manifest.
- Drift guard: `npm run check:loadcalc-vendor` (hashes + textbook cases).
- Used by `src/3d-analysis/solvers/threeMomentSupportLoads.js`.
