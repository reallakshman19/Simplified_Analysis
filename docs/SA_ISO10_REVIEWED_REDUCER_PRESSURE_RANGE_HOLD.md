# ISO10 reviewed source concentric reducer: outlet, pressure and explicit range gap
**Bounded source-native mechanical diagnostic; no engineering approval, shell/junction stress, normal Run, code or WT02 authority.** No source repository, vendor closure or solver defaults changed.

## Actual missing feature and correction
The lossless PTS native source reader already retained the original reducer outlet annulus, but the live 3D Calc model had no reducerOutlet. A geometry-only projection now preserves the exact original inlet/outlet and direct port IDs when the source raw native member, current properties, source component ID and neighboring PIPE sections agree (219.1×8.18 → 168.3×7.11 mm for the numerical control). It does not remove the original source HOLD. A changed outlet or nonconcentric/ambiguous source stays unqualified.

The separately reviewed flexible source case compiler now accepts the exact concentric tapered section only with explicitly selected `LOCAL_CYLINDER_SCREEN` source pressure model, consistent collinear adjacent sections and complete explicit physical inputs. Native actual per-case worker receives original tapered geometry, density, fluid, insulation, explicit pressure and case overrides. Independent analytic mass integrates the exact linear taper annular OD/ID squared means, and OD-linear insulation mean. Code and shell/junction approval withheld. Missing explicit selection or conflicting geometry/sections refuse; no source pressure model selected silently.

## Actual source-authoring and numerical comparison
Original PTS source pinned `622edddc88d560f0228f4f19c3757c55ec352f67`; actual independent native PCD pinned `1cd0a91ee33e0b48cade8ce398b3bac1bc701e19`. Original source created through its own authoring/route/elbow/support/case functions: 6 nodes/5 members, concentric 152 mm reducer and one exact 250 mm bend, explicitly stated mock member mass/temperature/pressure. Reopened source SHA `9b3f0cd9bcb9722d74a7f9f1229d6f1de585447f8a4187d5998c331a6fcf3a74`. Original source actual AUTO and target actual imported current native worker both return PARTIAL for the explicit taper pressure screen (local extension calculated, shell stress and junction forces not established).

| Case | Known mass kg | reducer pressure MPa | mean closed-end axial MPa | extension strain |
|---|---:|---:|---:|---:|
| SUS/OPE1 | 241.6107685944911 | 1.6 | 8.936712501456888 | 0.000018191727213426727 |
| OPE2/SUS2 | 252.17910202596659 | 2.4 | 13.405068752185336 | 0.000027597457004045162 |
| HYD | 262.74743545744207 | 3 | 16.75633594023167 | 0.000034109488525175115 |

**3,000** signed/source comparative quantities match: 2,120 node/flexible recovered case values, 855 signed range force/non-reducer scalar values, 25 explicit taper screen values. All 25 case-owner mass rows (dry, fluid, insulation, total) match. Independent Simpson integration of Lamé closed-end axial stress over 2,048 intervals verifies the source/native mean and Hooke extension. Actual source cylinder warning and native warning agree. All ordinary source results remain HOLD.

## Real source/native scalar mismatch preserved, not tolerance tuned
3 reducer range scalars do **not** represent an equivalent quantity. Original PTS loadCases.js uses a reducerRecovery/pressure-mechanical envelope at the hot state as a lower bound even for displacement-range assessment. Native PCD loadCases.js lacks that reducer envelope and returns the signed mechanical range stress. Signed endpoint force differences themselves match.

| Range (reducer S2) | Native mechanical scalar MPa | Original source scalar MPa |
|---|---:|---:|
| EXP | 10.35659532061626 | 19.450716532169988 |
| EXP2 | 13.83671554049156 | 29.21436387653046 |
| EXP12 | 3.384778199872362 | 29.21436387653046 |

The reviewed target result retains the **signed end-force differences**, explicitly sets the reducer scalar **HOLD** and explains the different scope. No source scalar is copied into native results or mislabeled as a displacement range. This is a real remaining parity gap, not three matching comparisons. The separately computed local-cylinder taper extension is not a shell stress. Follow-on: native sourced station-by-station local cylinder pressure+mechanical envelope versus independent source/sample and analytical cylinder recovery, expose separately from true signed force range; local solids, cone membrane, shell junction and code remain explicitly qualified or held.

Source replay: `node scripts/replay-pts-reviewed-reducer-route.mjs /path/PipingTools_Analysis`; target `node --test tests/sketcher-pts-native-project-cases.test.js tests/sketcher-iso05-source-reducer.test.js`; actual desktop imported route, reviewed pressure screen and reducer scalar HOLD in e2e/sketcher-iso07b-source-weight.spec.js.
