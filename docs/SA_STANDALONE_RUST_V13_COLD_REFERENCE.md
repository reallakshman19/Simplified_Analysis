# SA Rust V1.3 standalone parallel solver candidate
Status: bounded engineering reference, **not code or plant qualification**. No merge, deployment or solver-default change.

## Baseline and isolation
- Independent Simplified_Analysis main base `59f3af0f9d28d4ca685b588e4dfa8cf0f1b2d29e`, tree `f6d4374ec96663654eae2191a5029811cceaadbf`. No stacked dependency on SA #238 or PipingTools; those drafts are not assumed merged.
- Frozen CFDEI_Analysis PR #4 head `43b294b6f68701d4a57ef3a4f8a3b1e90f971440`, tree `cb3cc874047f5a7ca6295c69d5861fba855f4ee8`. Matching engine commit `5c70b89a56756a31ea4c7b0b9e38eb07fe48872f`, raw WASM SHA-256 `46feb9e3b564079a07b7225fc2e1b5e36e393c38541b4401518b9911ce239a4f`. Local static assets, Rust corresponding source and lockfile, GPL-3.0-or-later, exact wasm-bindgen glue. Independent repository build/CI; no remote model upload, runtime CDN, shared server, library checkout or sibling dependency.
- The new version manifest hashes raw WASM, unlike existing LF-normalized text vendors; existing vendor manifest rules and prior packages are untouched. Runtime also checks exact bytes before initialization.

## Architecture and files
1. `src/3d-analysis/AnalysisTab.jsx` adds optional engine selector in 3D Calc only. Existing (default) leaves the legacy Run and its native results unchanged. Rust/Compare Both opens a separate model-review panel. No automatic fallback or legacy state replacement.
2. `rust/adapter.js`: snapshot current Calc inputs, use existing normalized 3D model contract, require exact positions, IDs, section, mass terms and a named W or W+H review. Transform +Z to +Y using `(x,z,-y)`, preserve original node/support/member identity. Single explicitly reviewed material only; mixed or per-member E/nu authority is held rather than silently collapsed. Existing Error Check, support editor, Sketcher remain the way to resolve issues. No geometry mutation or repair. Nominal-wall, Euler–Bernoulli only. Explicit source contact law limitations and incomplete component mass are HOLD. Straight, explicitly represented reviewed chord/taper and explicit rigid body subset only.
3. `rust/priorReference.js`: separate archived original CII replay, not a live model conversion. Verifies original CII digest, canonical input digest and exact matched paired source/peer receipts with the frozen upstream code. Recreates reviewed 5° source chord physical/elastic length and mass, signed restraints, explicit rigid bodies/COG, taper, exact ideal normal/Coulomb, finite monotonic elastic branch, CNode links and zero masks. User selects archived route and explicitly accepts verified input. Independent Auto removes the prior fraction list only, retaining prior identity receipt and evidence.
4. `rust/ColdReferencePanel.jsx`: reviewed canonical summary, input digest, issue links to exact live model rows, existing Error Check route and explicit acceptance. Dedicated worker via `run/tasks.js`, `run/runInWorker.js`; worker startup failure and missing Worker cannot execute on main thread or switch to legacy. Abort terminates worker, and input hash/identity checks discard stale results. 
5. `rust/runColdReference.js`: exact byte verification, local WASM only, explicit accepted spec digest, upstream accepted-source receipt validation, strict signed result projection. `projectResults.js` maps node displacement/rotation and support reaction on pipe in original axes (N, N·m, mm), highest parent nominal stress, child ID, accepted fractions, physical equilibrium, code-null. Archived zero-rate H classified separately from source support reaction. UI table rows select valid active model node/member IDs; archived/generated IDs are never presented as live results. Legacy canvas heatmap stays legacy; cold result heatmap overlay deliberately pending. Export signed results and authenticated raw receipt.
6. `rust/legacyCompare.js`: invokes this repository's existing solver on the exact supported simple cold physical basis, or reviewed original input when representable. Requires full accepted steps, strict dimensioned equilibrium and equal mass basis. Reports diagnostic peak-normalized errors and absolute differences, never a numerical qualification or code PASS; if unsupported, unconverged or incomparable, the old route is HOLD and new receipt kept separate. Full advanced source laws are not silently simplified.
7. `src/vendors/cfdei-rust-v13/`: deterministic generated JS from verbatim reviewed CFDEI TypeScript (type stripping and import adaptation only), local WASM / manifest / Rust corresponding source. `tests/sa-rust-cold-reference.test.js` runs actual pinned binary and independent cantilever, sign, positive friction/gap, failure, stale/tamper, and legacy comparison controls. `scripts/check-rust-v13-browser.mjs` verifies packaged desktop controls, cancellation/restart, legacy default, signed receipt and source model immutability. Dedicated `.github/workflows/rust-v13-candidate.yml` uses the same local binary and no peer repository.

## Qualification gates
- Legacy focused workflow suite: 1,013/1,013 passed locally with all existing numerical routes unchanged. New focused tests 8/8; vendor manifest tests 8/8. Static artifact raw SHA matched pin.
- Original private archived BM/BUD/SYS exact prior schedule accepted in SA standalone task API: 6/6, 10/10, 10/10, zero rejects, signed receipts exactly equal original frozen benchmark route. No private input or result records in git. BM packaged actual UI import: 36 pieces/39 nodes/4 solver supports/11 declared restraint rows, unchanged original UXML before/after SHA 67d79dd38e4462b9b4aab3b503151e78365465fa08b4ceed5aa30a58e862d6d8, archived W+H accepted 6/6 and source payload distinct. All three archived prior schedules also accepted through the actual packaged 3D Calc panel (BM 6/6, BUD 10/10, SYS 10/10, zero rejects), each original UXML opened in Sketcher and imported into Calc separately. Independent signed comparison is maintained as private evidence; do not equate imported raw canvas and archived reference FE model. Source-format import is intentionally held by the first live adapter pending full source-law mapping; the archival reference never clears that hold.
- Prior evidence equivalence does not establish live UI model conversion correctness for arbitrary source fittings/restraints or any full OPE case. Full original CII live model projection and new signed heatmap overlays remain bounded qualification work; original source law data is not automatically repaired, replaced, or applied from the archival replay. Full thermal/pressure/OPE/SUS/EXP/OCC, code allowables, modal, tee/junction, finite and bilateral arbitrary laws, default switch and engineering release remain HOLD. No licensed CAESAR II execution is claimed.

### Synthetic controls and performance
The vendor/source audit matched all 55 verbatim upstream source/glue/WASM files, 0 mismatches. Live 3D Calc same-input synthetic control (authored dry straight cantilever, reviewed E/nu, simple anchor) has both engines independently evaluated as a diagnostic, signed deflection agrees with the hand calculation. Inherited workflow suite 1,013/1,013; new actual-WASM/failure controls 8/8; vendor manifests 8/8. Packaged UI checked default engine, real project import, explicit accepted hash, WASM fetch failure HOLD, cancel and restart, Compare Both, signed receipt, node/member ID selection and unmodified saved model. Initial exact-head dedicated hosted CI succeeded; the successor must rerun its own exact CI.
Optional `node scripts/run-rust-v13-scale.mjs 1000|5000|10000` runs actual vendored solver with generated nominal dry 10 m cantilever through the live canonical adapter and validates independent (qL^4/8EI). Local measured controls (single run, concurrent machine load; process RSS, not browser memory):

| Elastic members | DOFs | Relative tip error | Accepted/rejected | Review ms | Worker-task ms | peak process RSS MiB |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1,000 | 6,006 | 1.74e-16 | 1/0 | 347 | 1,009 | 119 |
| 5,000 | 30,006 | 3.47e-16 | 1/0 | 1,380 | 10,668 | 246 |
| 10,000 | 60,006 | 1.74e-16 | 1/0 | 6,865 | 17,051 | 397 |

Max force-relative residual 7.10e-14; max moment-relative residual 9.26e-16. Bounded synthetic scale only, not arbitrary 10k industrial topology or contact scale claim.

## Independent review prompt
Review this exact candidate as scoped; do not merge or release. First independently seal expected signed cold cantilever values, support direction/mass and contact invariants, and the source-byte custody rules. Then:
- Check branch base, full diff, manifest, exact binary identity (including built artifact), source provenance, independent package inputs and no sibling/CII network dependencies.
- Inspect `rust/adapter.js`: falsify with stale review, disconnected/zero nodes, mixed materials, unavailable mass, imported source laws/custody, unsupported geometry, OPE and pressure/thermal references. No silent field omission or inferred supports.
- Inspect `rust/priorReference.js`: corrupt original, canonical, paired receipt or fraction path; require a blocked replay. Compare source-specific signed vectors/parent member nominal stresses and every accepted contact/bilinear history against exact private references when authorized, not raw graphical count parity. Run actual UI with original UXML loaded, explicitly select archived basis, retain byte-exact source before/after.
- Inspect `runColdReference.js`, `projectResults.js`, `legacyCompare.js`, worker route and UI: exact acceptance fingerprint, local SHA and no fallback; abort/stale result handling, signed transforms and H support ownership, parent IDs, complete receipt, no code PASS/thermal result or false visual overlay. Compare Both is diagnostic only, old solver hold cannot be reported as equivalent.
- Verify smoke entry point, adverse controls, existing baseline and authored actual UI; no legacy or 2D/3D_Converters changes. Confirm all hosted workflows at candidate revision and any pre-existing unrelated failures separately.
- Independently declare READY FOR REVIEW vs engineering qualification HOLD; known shortcomings: imported-source live mechanics (not bypassable), full OPE and load ranges, material/fitting laws and native code verification, legacy-vs-Rust exact complete source comparison, live cold heatmap overlay, licensed CAESAR and owner release/default decision. No private fixture bytes may be published.

## Cumulative corrective draft — explicit hanger load ownership (2026-12-29)

The earlier standalone baseline and evidence above describe #239, not the new
cumulative draft. The corrective branch includes the exact cumulative #237 and
independent #239 tips (vendor checks, worker tasks and both optional diagnostic
panels retained). It does not alter the legacy solver selection/default, native
source rules, kernel coefficients or frozen WASM.

A canonical `spring_hanger` with `springRateNm=0` carries an applied H load;
it does not restrain the vertical degree of freedom. Both live and archived
signed-result projections retain the actual raw support wrench, mark such rows
`APPLIED_H_LOAD`, and accumulate the wrench in `appliedH_N` /
`appliedH_moment_Nm` rather than in the nodal restraint-only force/moment
vectors. Finite-rate hangers and independent fixed DOFs at the same node retain
their true restraint reactions. The original authenticated raw kernel receipt
remains unchanged and can be exported alongside the projected signed results.

The optional W+H route may review an otherwise native Calc legacy preview only
when its actual authored-mechanics hold derives exclusively from explicit zero
spring rate with a finite nonnegative installed H. It re-evaluates all other
authored holds, refuses stale/preview compatibility and source-custody paths,
uses the existing explicit review, and does not clear legacy pending-review
state. The legacy installed spring still requires a strictly positive rate.
A negative H magnitude is outside the current frozen reviewed hanger-law
contract (its sign is explicitly upward in model coordinates), and missing or
negative H/rate remains unqualified; no substituted force or source release.

Independent test oracles use Euler–Bernoulli signed cantilever equations and
inclined-beam 2×2 axial/bending tip compliance under gravity. They check W vs
W+H, Y/Z axes, positive/negative resulting reactions, true fixed moment at a
zero-rate H node, finite hangers, and frictionless/open/Coulomb stick/slip
with mirrored inclinations. The native raw signed end actions and equilibrium
are checked separately from the application projections and receipt hashing.
These authored controls do not establish unrestricted industrial or code
qualification, arbitrary nonlinear postyield response, signed downward H input,
or legacy equivalence for nonzero H.

### Positive-clearance friction schedule notice

For the optional live cold reference, an exact reviewed `normal_constraint`
with both positive clearance and effective positive friction receives a
nonblocking warning before review and alongside its result. Sticking reaction
can depend on the discrete accepted load-increment closure history; compare
like-for-like with the actual accepted increment count and exact fractions in
the existing raw and projected history. The projected export includes the
notice; canonical input, raw authenticated receipt, solver schedule, native
project and defaults are unchanged. An open positive-clearance friction law
also receives the notice because closure may occur under the reviewed loading;
zero clearance, zero effective friction or disabled friction do not.
