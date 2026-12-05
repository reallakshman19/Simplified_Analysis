# Vendored: loadcalc-master-data

Copy of LOADCALC's valve and flange weight master (`src/master-data/wtValveweights.json`,
repo reallakshman19/LOADCALC, commit in `VENDOR-MANIFEST.json`). Its SHA-256 equals the
`componentWeightSource` hash LOADCALC's Project Data records (Topo Validator weight master).

- 2,019 rows, 18 types (gate, globe, ball, check, butterfly, control valves; weld-neck and
  blind flanges; spectacle blinds), ratings 150 to 2500, by DN.
- Columns used: `TypeDesc`, `DN`, `Rating`, `RF/RTJ KG` (flanged-end weight, kg),
  `RF-F/F` (face to face, mm).
- **Read-only here.** Changes go to LOADCALC first, then re-copy and refresh the manifest.
- Drift guard: `npm run check:loadcalc-vendor`.
- Used by `src/3d-analysis/solvers/weightDefaults.js`.
