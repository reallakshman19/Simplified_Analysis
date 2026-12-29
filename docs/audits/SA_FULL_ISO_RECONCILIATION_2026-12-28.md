# Full ISO Draw to Simplified_Analysis: independent reconciliation update
**Decision: NO-GO for blanket full feature parity or engineering release.** Six source suites have bounded equivalent scope; the other 30 contain material limitations: 29 partial and one source-failure/partial. Every original missing workflow cluster now has a bounded implementation, but no honest claim that every feature is ported can be made.

## Exact evidence baseline
- Source PipingTools_Analysis main commit `622edddc88d560f0228f4f19c3757c55ec352f67`, tree `74b54e021315f6a65b61b3b6855358417e53706c`. Fresh source run `node --test gates/*iso3d*.gate.test.js`: 36 suites, 260 tests, 259 pass, one fail, zero skipped. Same WT01 source gate expects Carbon Steel but actual grade is A106-B at line 83, before further assertions. No source expectation changed. All **380** original ISO source module sizes and SHA-256s reconfirmed byte-for-byte against original audit evidence. Source git checkout reports CRLF filter differences outside ISO in legacy raw database files; ISO module hashes unchanged, source commit/tree unchanged, no remote source modification.
- Target candidate draft [#166](https://github.com/reallakshman19/Simplified_Analysis/pull/166), commit `60e9dbc79c9a603a15773b2fe8078b6f2b1bdac2`, tree `3e404b2a3a1e50b2cb0d04ca7a7294b504bf141d`. Exact Node 22.23.5 485 local focused/cumulative tests, 1017 prebuild tests, Vite build 36.45s. #163, #164 and #165 all had 16/16 hosted checks, including desktop browser. #166 hosted still running at audit cutoff.
- Native solver independent PCD upstream `1cd0a91ee33e0b48cade8ce398b3bac1bc701e19`; its separate source registry counterpart runs exact PTS provenance. Neither vendor tree/solver defaults nor source repositories changed. Draft stack remains unmerged and not deployed.
- CSV accompanies this report, one row for each source suite, baseline and current dispositions, actual target test paths, named remaining scope and original queue. A target test's existence and related evidence are not a source test re-execution and not suite-level full equivalence.

## Numerical benchmark evidence
| Comparison | Native vs original ISO Draw | Scope |
|---|---:|---|
| Sample Loop explicit complete mock #163 | 2,088 signed values; mass 541.619147 kg; OPE guide Y 6.837031 mm | Actual lossless project, native PCD worker; original known-load model only 368.679832 kg and PARTIAL |
| WT01 reviewed support, no loaded catalogue #164 | 6,000 signed values; mass 1423.637101 kg | 40 nodes/39 members, 4 arcs, 11 supports; exact source/target current model; known load only |
| WT01 catalogue variant #165 | 6,000; mass 1460.623837 kg | Original loaded row snapshot, duplicate OLET body and valve variant unresolved |
| WT01 reviewed RF valve and massless radial offset #165 | 6,000; mass 1603.833837 kg | Explicit separate review, tee dry weights missing |
| WT01 reviewed all dry owner masses #165 | 6,000; mass 1647.833837 kg | Exact dimension-matched approximate tee weights 28/16 kg; seven rigid fluid/insulation owner inputs unknown, membrane-only pressure; both PARTIAL |
| Standalone explicit rigid fluid/insulation #166 | 16 controls ×25 =400 exact-source and analytical signed values | Native actual static worker; mass 23.6106192983 kg vs old native 21.6 kg; stale hydrotest fluid mass prevented; unknown retained, shared ownership not claimed |

**Benchmark1 (WT02) remains UNVERIFIED:** pinned source main contains WT01_C2.uxml and a distinct Sample Loop, no WT02 file; remote branch-name search for WT02/mock/sample found none. This does not prove that a user-held or unpublished WT02 never exists. Need exact source fixture/path or confirmation of intended sample identity. Neither provisional WT01 nor Sample Loop is designated Benchmark1. No change to original source model, acceptance threshold or default.

## Priority remaining closure queue
1. **P0 / Benchmark1:** exact WT02 identity and same frozen model in both actual apps. Preserve all per-ID geometry, physical components, pressure/temperature/density, spring/contact, case and mass sources, compare signed per-ID reaction, displacement, stress and force, publish traceable tolerances. Real-source input missing is HOLD.
2. **P0 / common source case authority:** generalized exact source Auto case compiler including physical fitting/reducer and actual rigid/body/COG/inertia; preserve source support/contact law, thermal/history state and per-case fluid volume; current scoped comparison cannot release ordinary source Run. No unauthorized solver-default substitution.
3. **P1 / shared physical owner mass:** exact registered tee body fluid/insulation geometry and explicit allocation, not subtree or duplicated arm guess. Standalone rigid diagnostic #166 covers actual declared OD/volume and zero/unknown, not shared tee or whole WT01. Separate hypothetical full model must be labelled synthetic; actual WT01 still has seven missing owner entries.
4. **P1 / results and code:** full recovered interior hotspots, source S84/S41/local solid component, true as-drawn/deformed avoidance at physical hardware and steel, native signed case-result check/review parity; C2MAT edition, Sc/Sh/effective pressure and actual source factors; independent references and code authority not interchangeable with green tests.
5. **P1 / remaining workflow parity:** exact source process painter/donor, row elbow skip/keep, source fitting/source-change flows, source model ordering and selection; source stages and case-specific UI with true paired desktop gestures. Exact N48/N96 industrial rack solver parity remains open.
6. **External / engineering gate:** authorized real operating/material/vendor restraint boundary data, independent actual CAESAR/STAAD comparison and Windows owner acceptance; no fabricated certification.

Scope remains Stage 2. No merge/deploy/release or solver-default change authorized. Master Index remains the shared live work queue.
