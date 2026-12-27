# Native 3D Calc known-load comparison: original Sample Loop

The independent native PCD load-case engine, PipeComponentData
1cd0a91ee33e0b48cade8ce398b3bac1bc701e19, was exercised through the real
original lossless project → Sketcher → 3D Calc handoff and actual Node worker,
using the bounded opt-in **Native project comparison** panel. This is NOT
the migrated PTS engine or an ordinary full-model publication. Original PTS
pin 622edddc88d560f0228f4f19c3757c55ec352f67 and original project SHA
780cc61a6f5cf5d8783ebea905a5e6d10e2927461947e3a16599e273990bb952.

The source itself is PARTIAL: three unknown dry masses, unknown insulation
thickness, MEMBRANE_ONLY 1.5 MPa (no pressure extension). No default
density or missing mass substitute is introduced. The comparison reconstructs
the exact original model from independently checked retained raw project
and live Calc physical inputs, uses the explicit source bend factor and
source project pressure correction, original 70°F/350°F, bilateral guide,
and source case definitions SUS/OPE1/HYD. All original six nodes/two arcs
are retained; generated intermediate arc nodes are not confused with
original source IDs. Runtime checks the independently calculated known
mass, unknown-load ledger, signed equilibrium and worker/input/source
receipt, refusing changed archive, changed live input, additional HOLD,
cancelled/stale and mismatched worker receipts.

| Quantity | Original 3D ISO Draw | Native Calc PCD |
|---|---:|---:|
| SUS known mass kg | 368.679831996 | 368.679831996 |
| SUS anchor FY N | approx 0 | approx 0 |
| SUS anchor FZ N | 3019.718547942 | 3019.718545943 |
| OPE1 anchor FZ N | 3333.167302102 | 3333.167303121 |
| SUS guide Y movement mm | −0.541748461 | −0.541748460 |
| OPE1 guide Y movement mm | 7.037804828 | 7.037804825 |

216 signed original node quantities (6 nodes × 6 reactions + 6 movements
× 3 cases) matched. Absolute maximum error: 0.000001999 N force,
0.005774588 Nmm moment, 0.000000006876 mm displacement and
0.000000000004022 rad rotation. Assertion bounds: max of relative 1e−7
and absolute 1e−5 N, 0.01 Nmm, 1e−7 mm, 1e−8 rad; no changes to solver
convergence tolerances, no numerical tuning to source.
All five owner known masses and the three missing dry terms preserved;
code and proof of complete plant loads withheld. **PARTIAL_KNOWN_LOADS**
not full benchmark acceptance. User has not yet identified WT02; Sample
Loop is a distinct built-in model. Ordinary public exchange is not the
same model (source mass 541.599176972 kg after assumed dry inputs).
