# IM04 — solver qualification register (working)
Baseline: migration candidate 56d5d210, exact donor registry and solver compiler retained. A registered method is not the same as an exposed user workflow. The actual Check allowlist has four choices. This register separates UI route, dispatch and numerical qualification; APIs are not counted as UI witnesses.

| Registered method | Actual user route | Independent numerical evidence / qualification |
|---|---|---|
| spatial-frame-3d | Advanced Spatial → Direct static equilibrium | PASS bounded straight-annulus Euler–Bernoulli: 36 independent closed-form runs, 106 comparisons from the donor analytical harness; actual blank UI 2m gravity cantilever 6/6 signed mass/force/moment/tip displacement/rotation/stress, worst 5.263e-12% conditional on stated Carbon Steel family properties. Missing dry/fluid/insulation mass returns PARTIAL, not a qualified zero-load result. |
| piping-load-cases | Auto with stable supports; ISO Cases; Advanced Spatial REPLAY | Actual Auto sample ran, OPE1 PARTIAL due missing hot allowable and wall basis. Separate case qualification pending. |
| gc3d-cantilever | GC3D / Branch Screen on compatible unbranched layout; Auto fallback for unrestrained topology | Screening scope; independent UI witness pending. |
| branch-screening | GC3D / Branch Screen or Auto on branched layout | Topology dispatch; independent UI witness pending. |
| physical-flexibility-cases | Registered API / compiler; not independently selectable in Check | NOT VERIFIED from UI. |
| physical-flexibility-3d | Registered API; not independently selectable in Check | NOT VERIFIED from UI. |
| piping-stress-project | Registered API / compiler; not independently selectable in Check | NOT VERIFIED from UI. |
| contact-history | Advanced Spatial CYCLE; history internal to Auto cases | Direct cycle and held/nonconverged contact witnesses pending. |
| modal-frame-3d | Auto / replay companion when converged operating case and mass basis permit | Actual Auto sample produced modal companion with partial basis. Independent modal numerical qualification pending. |
| response-spectrum-3d | Registered API / compiler; not independently selectable in Check; requires spectrum points | NOT VERIFIED from UI. |
| straight-pipe-pressure-design | Auto / replay companion, requires complete equivalent pressure basis | Actual Auto sample 0/3 passed, 3 unassessed and displayed as such; positive independently checked wall case pending. |
| equipment-loads | Registered API; not independently selectable in Check; requires nozzle load data | NOT VERIFIED from UI. |
| simplified-2d | Registered API; not independently selectable in Check; planar nonbranch conditions | NOT VERIFIED from UI. |

Native reviewed Rust is a distinct reviewed reference path, not an additional one of the 13 JS registry IDs. Its solve/review receipt must be qualified separately.

The source contract normalizes unknown saved modes to Auto; no arbitrary registry-id injection establishes UI availability. Transport success or job DONE is not engineering qualification: verify actual projected status, signed outputs, assumptions and cause of held/unavailable results. Retain warnings; never replace missing engineering source data with fabricated values. No default change or release is authorized by these checks.

The reproducible browser test authored both cantilever controls with ordinary controls in a blank UI, then exported the actual project and actual solver receipt, checked signed quantities against independent closed forms and screenshots. Source screening convention 29.5e6 psi at 70F / 7,850 kg/m³ is documented in donor material properties, not claimed to qualify a particular grade or code.

### Result custody correction found by browser replay
A browser export clicked during Advanced Spatial REPLAY returned a RUNNING receipt with the new REPLAY input fingerprint but the previous static result, and no raw result. Its prior numerical status was CALCULATED. The UI called it stale, yet the exported identity and result did not belong together. This is not a solver equation defect. The recipient-only adaptation clears the current result when a new request begins, leaving the existing prior receipt available while STALE before a new check. During the gated worker load the actual Results JSON action is disabled and no old summary is shown. The donor's worker, kernels, engineering mode selection and defaults otherwise remain unchanged. The override manifest binds both exact source and replacement SHA.

### 31 December 16:34 evidence (actual source-runtime UI)
- Blank direct Spatial: 6/6 signed comparisons, worst 5.263e-12%; missing-mass negative displays PARTIAL, including the 0 result, not an engineering pass.
- Auto, ISO Cases, Spatial REPLAY, and straight GC3D each recovered root Fz +314.304 N, root My −314.304 N·m, tip Uz −0.5147323 mm, and root nominal bending 5.983271 MPa against the independent cantilever equations (16/16 quantities at roundoff). GC3D's PASSED is bounded screening only.
- Auto and REPLAY independently exposed the first bending pair, 27.4381856 Hz versus analytical 27.30835285 Hz (0.47543%, 4/4 modal checks). Same underlying kernel, not four independent solver implementations.
- Spatial CYCLE correctly held with specific reason “A contact cycle needs at least one enabled contact.” This is a readiness falsifier, not convergence qualification of a real friction/contact case.
- Total actual authored positive control: 26/26 quantities within 1%; 4 completed alternate dispatches and one held contact route. Two negative checks: missing mass and missing contact. Receipt race corrected and actual held worker screenshot confirms no export for the unaccepted request. No page errors.
- Still pending: branch selection, actual contact cycle/nonconvergence, positive pressure coverage, material-specific references, native reviewed path and all API-only entries. Do not call IM04 complete.

### Pressure companion — positive and physically insufficient wall control
Actual blank UI models with P=1.5 MPa, OD114.3 mm, S=137.9 MPa, E=W=1, Y=.4, corrosion 1 mm and mill tolerance12.5%. The independent supplied-equation arithmetic gave thickness .618953069 mm, required nominal 1.850232078 mm. For wall6 mm effective 4.25 mm, capacity 10.56943192 MPa, utilization .308372013 and coverage 1/1 PASSED. For wall1.5 mm effective .3125 mm, capacity .755699255 MPa, utilization 1.233488052 and coverage 1/1 FAILED. All 10 numbers matched exactly; source factors are explicitly a user-supplied arithmetic control, not code or material qualification. Neither overall case completion nor UI status overrides the individual wall coverage result.

### Branched selection and normal-contact cycle
Actual blank UI built a T with center N2 at (2000,0,0) and three connected member IDs; GC3D selected branch-screening. It correctly presented SCREENING_ONLY with assumed anchors N1/N3/N4 and missing dry mass on S2/S3. Conditional on only the known applied S1 family-estimated mass, independent signed global force residual <2e-12 N and moment residual <3e-9 N·mm (not a general branch SIF or full-mass qualification). Material family on an inherited downstream member does not by itself establish source density authority; this remains an input provenance limitation, not a license to fabricate weight.
Actual blank UI 2m cantilever with anchor and explicit free-end one-way REST, zero gap, k=1000 N/mm, zero thermal delta and gravity. Independent compatibility gives R=W L³/(8EI)/(1/k+L³/(3EI))=95.903830568 N, root Fz 218.400169123 N, root My −122496.33855496 N·mm, tip Uz −0.095903830568 mm. All 22 actual accepted stages and 110 comparisons (including spring energy) within 2e-12%, with active bearing and converged equilibrium. This is a normal-only finite bearing verification. Friction, lift-off, thermal cycling with a nonzero temperature change, nonconvergent histories and experimental qualification remain separate.

### Bounded adjacent material provenance correction

The original actual T geometry inherited the material name on two extended pipes but lost its explicit user basis. Recipient runtime now copies a declared user material identity (including existing number/code, if present) only from an unambiguous adjacent PIPE to a newly authored PIPE. The historical source leg is retained separately, distinguished in input-source receipts and round-tripped in authored UXML. Direct material selection removes this historical reference; a bare default name, catalogue/unknown authority, non-PIPE source/target or conflicting adjoining PIPE identity remains unqualified. No grade or component mass is invented; original donor files and solver kernels remain unchanged. Both axis and explicit XYZ operations have positive and negative contract checks.

The same T control yields 32.05008842895 + 32.05008842895 + 24.03756632171 = 88.13774317962 kg using the documented family screening estimate. All three member dry masses are now available, but massProperties.complete correctly remains false because density is an assumption, not source-qualified. The method remains SCREENING_ONLY with assumed end anchors. Independent resultant: Fz = −864.33599915239 N, Mx = −176795.999826625 N·mm, My = +1728671.998304778 N·mm before adding support reactions. Exact grade/property and general branch SIF remain unqualified.

Actual packaged standard UXML export and both fresh-tab and same-session reopen retain both historical source references. The same-session attempt initially paused at the existing unsaved-changes confirmation because solver selection changed after saving; an actual synthetic-fixture acceptance completes import. This is intended work protection, not an import data-loss defect. Both routes now form a browser test with explicit source checks.

### Native Rust reviewed cold reference: actual blank authoring

Created 1 m X-axis cantilever using ordinary canvas controls; OD 114.3 mm, wall 6 mm, anchor N1, material family and zero fluid/insulation. Check explicitly held Rust cold reference without a reviewed modulus, and solve was disabled. User-input repair through Engineering Table staged E=200000 MPa, ν=0.3, ρ=7850 kg/m³ and explicit modulus override as a synthetic analytical control. Compare Both remained distinct from the default Existing engine and required a separate review confirmation. Local packaged Rust WASM ran, code NOT EVALUATED and engineeringQualified=false.

Four independent signed closed forms: Fz +157.151999845889 N, My −78575.9999229445 N·mm, tip Uz −0.0327169240426387 mm, tip Ry +0.000043622565390185 rad; all relative errors below 6e−14%. This qualifies the bounded gravity-only cold reference and source-axis mapping, not pressure, thermal, code, prior-source production files, or general nonlinear qualification.
