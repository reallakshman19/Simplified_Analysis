# ISO10 shared rigid-owner and mass-complete WT01 synthetic cases
**No ordinary Run, release, solver default, code or plant qualification. WT02 is not identified.** This is a separate explicit numerical control, not a substitute for Benchmark1 or an actual vendor/plant mass specification.

## Shared owner rule
A source TEE is eligible only when three exact source arm IDs, the unique common center, opposed run ports and perpendicular branch, and a reviewed nonoverlapping arm volume/envelope allocation agree. The stated total fluid volume must equal the three explicit arm allocations. Dry mass stays once per physical owner through native PCD's existing length allocation: either one consistent explicit dry owner amount or exactly one shared source catalogue row. Missing geometry, repeated port IDs, mismatched review, child mass overrides, parent COG/length, generated arms or conflicting source owner fields refuse. This does not establish actual tee cavity geometry or physical insulation intersection volume; those declarations must come from reviewed engineering data for a real project.

Each arm's insulation uses the explicit OD, thickness, density and actual arm length. Existing PCD rigid mass transport consumes that precomputed insulation without marking the TEE as a generated arm or adding a duplicate body. A static mass snapshot computes fluid from case/member/project inputs and preserves explicit zero/unknown rules. A case series instead retains the explicit nonnegative volume so actual PCD load cases independently recalculate fluid density (not a precomputed old-density mass). Case series refuse missing density/volume/envelope/insulation. Neither vendor tree changes.

Seven original ISO Draw registry controls vs the actual native PCD worker and independent arm-wise formulas: 700 signed quantities, including one grouped owner, three rigid bodies, four nodes in each case; 100 signed numeric outputs per control. Explicit grouped dry 42 kg, 6e6 mm³ fluid volume and explicit nonoverlap exterior insulation; operating 800 kg/m³, hydro 1000, empty 0:
- Operating dry 42, fluid 4.8, insulation 1.094845039776043, total **47.894845039776044 kg** (legacy native 46.8 kg). COG [238.953045913243,16.570431130136,0] mm; +478.948450 N anchor vertical reaction; signed moments +7936.382312 and −114446.191058 Nmm.
- Hydro **49.094845039776054 kg**, empty **43.094845039776054 kg**.
- Reverse input order, zero-volume/insulation branch, zero dry total, signed acceleration all match. 17 malformed allocation vectors refuse. No automatic review based only on an owner ID.

## Separate synthetic whole WT01 frame
Freeze the prior exact all-dry reviewed WT01 mock and original 40 nodes/39 members, four physical elbows, 11 supports, six frictionless contact faces and 35 physical owners. Source remains unchanged. Deliberately declare synthetic per-arm volume/envelope for both shared tee owners, five standalone rigid fittings; generated OLET radial offset remains massless. Operating fluid density explicitly 800 kg/m³ across the model and hydro 1000 kg/m³; explicit external pressure zero and closed-end extension. These values are NOT sourced vendor cavity/OD or actual user operating data. Geometry, dry approximate tee catalogue masses (28/16 kg), RF valve 144 kg and source reviewed spring/clearance are retained. Exact native-source XML SHA-256 `820ffbda4eff8fb429b11ea178dc2bb93369dfc5f28bb544d456e06343d6d4a4`. Explicit owner allocation reviewed against original port IDs, frozen digest.

Actual original source ISO Draw AUTO vs actual imported Sketcher → Calc → native PCD worker:
| case | known mass kg | S06 spring Z force N (original source) |
|---|---:|---:|
| SUS | 1563.9106799764716 | -38.80203422149822 |
| OPE1 | 1563.9106799764716 | -3883.937183929469 |
| HYD | 1675.6011518641326 | -38.558856081239355 |

Every 35 physical owner dry, fluid and insulation row known in the synthetic model; all 6 face identities/modes/normal forces/clearance and owner rows verified. Original 6000 signed original-node/flexible recovered values plus 468 signed rigid-body values (12 bodies ×13 ×3 cases = dry/fluid/insulation/total, COG, subtree root force/moment) = **6468** signed comparisons. Preserved source pressure limitation warnings: S13 tapered reducer pressure extension unavailable without selected local-cylinder screen, and S25 cylinder strain is a member approximation, not local fitting/joint deformation. Both frames remain PARTIAL; UI explicitly shows **MASS_COMPLETE_FRAME_PARTIAL** and the two pressure limitations, not a misleading calculated design result. Exact source raw and live snapshot binding, frozen source SHA, case receipt, stale/cancel guards prevent publishing results for edited projects. Original source ordinary Calc remains HOLD. No synthetic values silently inserted into actual WT01 or WT02.

Reproduce:
- `node scripts/replay-pts-shared-tee-mass.mjs /path/PipingTools_Analysis` and `node scripts/replay-pts-wt01-explicit-mass.mjs /path/PipingTools_Analysis` re-run the original pinned source (no source edits).
- `node --test tests/sketcher-pts-shared-tee-mass.test.js tests/sketcher-pts-native-rigid-mass.test.js tests/sketcher-pts-wt01-native-cases.test.js`.
- Desktop browser actual imported UXML → source comparison panel → explicit synthetic review → actual native worker → current result with 35 owner mass entries, separate hydro case and normal Calc HOLD, included in e2e/sketcher-iso07b-source-weight.spec.js; hosted required.

Remaining material source limits are actual WT02 identity and actual shared fitting inputs, generalized source-aware case authority (not a frozen synthetic model), reducer local cylinder/solid and branch hotspot/pressure behavior, code/material authority, and full source workflow reconciliation. No engineering release.
