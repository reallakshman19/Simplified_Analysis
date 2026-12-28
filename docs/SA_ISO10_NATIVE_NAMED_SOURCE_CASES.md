# ISO10 source-aware named mechanical cases and range review
**Bounded native flexible frame and preserved source case profile.** Original source PipingTools_Analysis `622edddc88d560f0228f4f19c3757c55ec352f67`; native PCD `1cd0a91ee33e0b48cade8ce398b3bac1bc701e19` unchanged. No default changes, engineering qualification, ordinary Calc source result, code utilization, or WT02/Benchmark1 claim.

## Actual source case compiler gap
The native source project comparison used only SUS/OPE1/HYD defaults and explicitly refused the retained `caseInputs` record. The original ISO Draw compiler builds OPE2 with common and per-member overrides, optional signed node loads/movements, separate SUS2 when mechanical inputs differ and corresponding EXP2, optional OPE1→OPE2 EXP12, and independently specified HYD member pressures/fluid density. Empty OPE2 profile can share SUS. Case restraint/spring changes and code material registry are not covered by this diagnostic.

New bounded translation `ptsNativeNamedCaseInputs.js` honors original source semantics for independently solved reviewed flexible models: explicit F temperatures and MPa axial basis, positive/nonnegative fluid/insulation fields, validated per-member and per-node identities; signed loads/movements; exact SUS/SUS2 thermal off; source case hydro density and per-member pressure priority. Unknown case fields, duplicate IDs, unknown member/node IDs, invalid numbers/pressure modes, source restraint/spring changes, unreviewed contact/rigid mass histories, nonempty code registry and EXP12 without OPE2 fail closed. The current real source import/handoff remains geometry-only for ordinary 3D Calc; separately reviewed diagnostic is allowed for the originally verified 6-node/5-member complete flexible Sample Loop. No solver engine replacement or source authority bypass.

## Independent actual source comparison
Separate explicit Sample Loop project is created with the source application's own case edit functions, frozen and reopened, then run through actual source AUTO. SHA-256 `b35c43b9db96ff1c2919d3c17d36dc06d481b3921aa55b1c9a2a117f96642e1c`. Source OPE2 common 250°F/70°F, hydro/operating pressures explicit MPa, fluid 800 kg/m³, insulation 10 mm and 130 kg/m³, S4 300°F, 900 kg/m³ and 1.4 MPa, N5 +250 N Y and +1000 Nmm MZ. HYD 1050 kg/m³, 2 MPa and S4 2.2 MPa. Those are explicit mock data, NOT original plant settings. Native actual Sketcher → 3D Calc → independent underlying PCD worker matches:
| Case | Known mass (kg) | guide N5 Y (mm) |
|---|---:|---:|
| SUS | 541.6191465497316 | -0.7425219365469601 |
| OPE1 | 541.6191465497316 | 6.837031351938073 |
| OPE2 | 508.7510757476326 | 5.410201478134628 |
| SUS2 | 508.7510757476326 | -0.050713012523094056 |
| HYD | 553.3004984218855 | -0.7313366203143232 |

All five frames calculate and complete physical mass ledger; source calls its case screening calculated, native case screen remains PARTIAL (no code acceptance inferred). 3,480 signed case node/end-force/stress/strain values plus 1,521 mechanical range values (117 scalar stress screens and 1,404 signed endpoint end-force differences across 39 recovered flexible elements ×3 ranges). All 25 case-owner mass rows (four mass quantities each) and exact source IDs retained. Range endpoint pairs EXP SUS→OPE1, EXP2 SUS2→OPE2, EXP12 OPE1→OPE2, not arbitrary scalar stress subtraction. Existing native range engine calculates signed force-range recovery; source-native comparison directly uses original endpoint forces. UI shows current scoped result and signed differences, code ratio withheld, normal source Calc HOLD. Real browser actual import/case selection/ranges added.

Reproduce pinned source: `node scripts/replay-pts-named-source-cases.mjs /path/PipingTools_Analysis`; target `node --test tests/sketcher-pts-native-project-cases.test.js`. 14 malformed/unsupported input negatives and identical-profile SUS sharing check. General source Auto, contact and case-dependent rigid insulation/body allocation, full edition-specific design code, equipment and actual WT02 identity remain outside verified scope.
