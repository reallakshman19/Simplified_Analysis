# Handover: one 3D tab with mature solvers (2026-12-10)

For the next agent or engineer who picks up 3D analysis in Simplified_Analysis.

**It covers:**
- where the 3D merge stands;
- which 3D solvers exist across the owner's repositories, and how mature each one is;
- the agreed plan for what to build next, in order (§6: P1 to P9, big items first).

**The short version:**
- 3D Calc becomes the one 3D tab.
- Its methods: the per-leg empirical method, plus three solvers from PipeComponentData's engine (Spatial Frame, Piping load cases, Physical flexibility).
- Every method shares the nozzle and flange checks.
- **Next step: P1, vendor the engine.** It is waiting for the owner's yes.

**Context:** the session that wrote it owns both LOADCALC and Simplified_Analysis.

## 1. The owner's direction

**2026-12-10, the owner's words:**
> "We need one 3D solver with best UI, may be 3 solvers (Which have matured) and 1 matured empirical solver along with nozzle check etc."

and then, on the order:
> "start with big ticket items, plan the sequence of operation"

The owner also pointed to:
- PipeComponentData's **3D Stress & Network** tab (reallakshman19/PipeComponentData, `pipetools/`);
- Simplified's **Pipe Solver › Spatial Frame** sub-tab.

**This widens the earlier goal.** The first goal was "we do not require two 3D analysis solvers", which became `docs/PLAN_MERGE_3D_SOLVER_INTO_3D_CALC.md`. The new goal is:
- **one** 3D workspace;
- **three mature solvers** and **one mature empirical method**;
- shared checks: nozzle, flange, code stress.

**Standing owner rules that still apply:**
- **Never drop a calculation method in Simplified.** Methods stay side by side behind a visible picker (owner, 2026-12-05). Less mature methods can move to an "Advanced" group. They are not deleted.
- **Simplified serves trainees and designers, and is also used for real work.** It is driven by UI input and works from scratch or from an import.
- **LOADCALC stays empirical.** A beam or stiffness solve belongs to LFEA. Simplified's frame solver may only give LOADCALC an outside reference file.
- **Process:**
  - Push, open a PR or merge only on the owner's yes.
  - "Merge" means merge after CI `certify` passes on the current head, with `--match-head-commit`.
  - Never rewrite history or force-push.
  - Never commit client documents or secrets.
  - Always name the repo with a PR number.

## 2. Where the 3D merge stands (Simplified_Analysis)

`docs/PLAN_MERGE_3D_SOLVER_INTO_3D_CALC.md` has six steps. Five are merged:

| Step | What | PR | Merge commit |
| --- | --- | --- | --- |
| 1 | Lumped-route adapter: the 3D Solver engine fed from a 3D Calc model, parity tested | reallakshman19/Simplified_Analysis#20 | |
| 2 | Method selector in 3D Calc. Per leg (default), Lumped GC, Lumped 2D Bundle. Force convention 12EI (default) or 3EI. Optional short-drop rule. | reallakshman19/Simplified_Analysis#21 | 2748926 |
| 3 | Imposed anchor movement (nozzle growth or settlement), used by every method | reallakshman19/Simplified_Analysis#22 | 31ffbcd |
| 4 (nozzle part) | Vessel nozzle at an anchor: MIST shell screen and vendor allowables, with the chosen method's loads. A ratio over 1 fails the calculation. | reallakshman19/Simplified_Analysis#23 | f6f214f |
| 5 | 3D Calc Save/Open (`3d-calc-project-v1`). Old Pipe Solver `3d` projects open in 3D Calc with the same per-axis results. The four 3D Solver fixtures are in the 3D Calc mock bar. Method labels. | reallakshman19/Simplified_Analysis#24 | ce6f960 |
| 4 (flange part) | Koves leakage, pressure–temperature rating and gasket at flange components | not started | |
| 6 | Retire the Pipe Solver › 3D Solver sub-tab | **paused** (see 2.2) | |

### 2.1 What 3D Calc does today (main at ce6f960)

**Methods** (`src/core/solvers/gc3d/calcMethods.js`):
- **Per leg (GC3D):** each straight leg is a guided cantilever. Any network, including tees and several anchors. Branch networks route to BRANCH_SCREENING.
- **Lumped GC** and **Lumped 2D Bundle:** the former 3D Solver engine (`runExtendedSolver`). One route, two anchors, one pipe size.

**Shared behaviour:**
- **Expansion rule:** net between anchors (default) or total run.
- **Force convention:** 12EI or 3EI.
- **Short drops:** off by default for per leg, on by default for the lumped methods.

**Anchor movement:**
- Stored on the node as `imposedMovement_in {x,y,z}` and set in Node Properties.
- Per leg, net rule: each path absorbs |α·ΔT·net − (m_end − m_start)|.
- Lumped: δ = |net·e + m1 − m2|.

**Nozzle check** (`src/core/solvers/gc3d/nozzleCheck.js`, panel `src/3d-analysis/NozzlePanel.jsx`):
- Stored on the anchor as `node.nozzle`.
- Piping loads come from the chosen method:
  - per leg: shear and moment from the anchor leg, axial force from the legs at its far end;
  - lumped: route force per axis, M = S·Z.
- Loads are read in WRC 107 axes (F_r, V_L, V_C, M_L, M_C, M_T).
- `mistShell` is the same equation as the 3D Solver's. `vendorInteraction` gives the max ratio over the given limits only.
- **Limits:**
  - loads are magnitudes, with no signs;
  - torsion from adjacent legs is not included.

**Project files** (`src/3d-analysis/project/calc3DProject.js`):
- `buildCalc3DProject`, `parseCalc3DProject` and `pipeSolver3DToCalc3D` do the work; the toolbar has Save and Open.
- Old 3D Solver projects:
  - open on the lumped method they used, with the 3EI force convention;
  - boundary movement → anchor 2 movement;
  - vessel data → a nozzle at anchor 1, with its vendor nozzle loads as the vendor allowables;
  - flange data is not used.
- **Known effects of opening old projects:**
  - The ten-leg fixture now fails its nozzle check: its piping loads exceed the vendor loads, ratio 2.6.
  - Old projects show NOT_QUALIFIED until a fluid density is entered, because the 3D Solver had none.

**Tests in CI (`check:workflows`):**
- `lumped-route-parity`;
- `gc3d-calc-methods`;
- `gc3d-anchor-movement`;
- `gc3d-nozzle-check`;
- `calc3d-project`.

**Browser tests:** these 3D Calc specs pass locally but are **not in CI yet**. Adding them is part of step 6.
- `e2e/3d-simplified-calc-method.spec.js`;
- `-anchor-movement`;
- `-nozzle`;
- `-project`.

### 2.2 Why step 6 is paused

**Retiring the 3D Solver sub-tab now would remove its Koves flange screen from the app's 3D path.** That screen covers the P–T rating lookup, the gasket from the DB, and the equivalent-pressure leakage check. It would also delete three tests CI runs today:
- `e2e/functional-workflows.spec.js`: "Phase 2: 3D Solver validates flange rating, gasket, and temperature basis…";
- `e2e/functional-workflows.spec.js`: "Extended 3D reports a failed flange screening when pressure exceeds the rating…";
- `e2e/pilot-sample-workflows.spec.js`: PILOT-SAMPLE-3D-001 (guided cantilever + MIST/Koves).

That breaks the owner's never-drop rule and the plan's finish line ("every former 3D Solver result reproducible in 3D Calc"). The owner was asked to choose between "flange checks first" and "retire now anyway". **The owner then chose "start with big ticket items"**, so step 6 now waits for the shared flange check: §6.3, P7 then P8.

**State of the branch:**
- `calc3d/step6-retire-3d-solver` exists locally, branched from main at ce6f960, with no commits and not pushed.
- The local checkout of Simplified is on that branch.
- This handover file is uncommitted on it.

**Step 6 map, for whoever does it:**
- **Sub-tab list:** `src/calc-extended/components/CalcExtendedTab.jsx`, line ~148 (`['3d','3D Solver']`); content at ~223.
- **Codec:** `src/calc-extended/project/pipeSolverProjectCodec.js` still accepts variant `3d`. Keep it, so old files still open, but route the user to 3D Calc, which already parses them.
- **Tests that drive the sub-tab** (move them to 3D Calc or retire them):
  - `e2e/functional-workflows.spec.js` lines ~245, 264, 308–330, 384–405, 417–440;
  - `e2e/pipe-solver-validation.spec.js` (the four `3d-*` fixtures; the numerical parity already exists in `tests/calc3d-project.test.js`);
  - `e2e/pilot-sample-workflows.spec.js` line ~203;
  - `tests/functional-workflows.test.js` lines ~969–991, 1219, 1276;
  - `scripts/run-pipe-solver-validation.mjs` line 25;
  - `e2e/helpers/pipeSolverValidation.js`.
- **Data:** `benchmarks/pilot-samples/` (manifest, results JSON/MD, `pilot-sample-03-3d.pcf`).
- **Docs:** `TRAINEE_WALKTHROUGH.md`, `docs/PIPE_SOLVER_VALIDATION_PLAN.md`, and the nine-tab registry.
- **CI:** `.github/workflows/release-candidate.yml` line 91 lists the e2e specs CI runs. Add the four 3D Calc specs there.

## 3. Every 3D solver the owner has today

### 3.1 Simplified_Analysis

| Where | Engine | Kind | What it covers | Evidence |
| --- | --- | --- | --- | --- |
| 3D Calc, Per leg | `src/solvers/3d/solveGC3D.js` | Empirical (guided cantilever per leg) | Any route; SIF; expansion rules; anchor movement; nozzle | 7 test files; several mocks; CI unit tests |
| 3D Calc, Lumped GC / 2D Bundle | `src/calc-extended/solver/ExtendedSolver.js` via `lumpedRouteAdapter.js` | Empirical (one guided cantilever per axis) | Two-anchor single-size route; friction (2D Bundle) | 4 fixtures × 2 methodologies parity-tested against the old 3D Solver |
| Pipe Solver › 3D Solver | `ExtendedSolver.js` | Empirical + MIST + Koves | As above, plus the flange screen (P–T, gasket, leakage) | Being retired into 3D Calc (step 6) |
| 3D Calc, branch networks | `src/core/solvers/branch/` via router | Empirical screening | Tees | 1 test file |
| Pipe Solver › Spatial Frame | `src/core/solvers/frame/solveSpatialFrame.js` (27 KB) via `solveEngineeringProject.js`, UI `IntegratedEngineeringPanel.jsx` | Linear 6-DOF frame (stiffness) | Euler–Bernoulli centreline frame; bilateral supports; explicit pressure thrust; member recovery. Its own warning says no contact/friction, no pressure membrane stress, no code stress. | 5 test files; BM-02, IR and specialist samples |
| Pipe Solver › Equipment Loads | `src/core/solvers/equipment/solveEquipmentProject.js` | Checks on frame reactions | Wrench to nozzle axes; vendor interaction; **MIST**; **Koves flange screen** | 1 test file |

**Note:** the Koves flange screen also exists in **Equipment Loads**, fed by Spatial Frame reactions. So retiring the 3D Solver does not remove the Koves equation from Simplified. It removes it from the 3D Solver workflow: rating and gasket from the DB, fed by lumped-route loads.

### 3.2 PipeComponentData (reallakshman19/PipeComponentData)

**Snapshot read:** origin/main `befecdb` (2026-12-09), extracted read-only to `D:\CodeE\_cache\pcd-main`.

**The owner's local clone `D:\Code-G\pipedata` was not touched.** It is on branch `fix/db-svg-mobile-audit`, has uncommitted data changes, and is 405 commits behind origin/main.

**Engine:** `src/engine/`, about 1 MB of plain JS. It has no DOM, `window` or three.js; it depends on `src/validation/`. Solvers are registered in `src/engine/index.js` (`createSolverRegistry`). The 3D Stress & Network dropdown is in `pipetools/js/network3d/ui.js`.

| Dropdown label | Solver id | Level (as registered) | Engine | Tests referencing it (files) |
| --- | --- | --- | --- | --- |
| Auto — recommended | `auto` | picks physical flexibility for linear statics | `src/engine/project/analysisMethod.js` | 1 (policy test) |
| Physical force/flexibility (non-FEA) | `physical-flexibility-cases` / `-3d` | LINEAR_ELASTIC_FRAME | `src/engine/flexibility/` (77 KB: force method, redundants, sparse equilibrium, junction compliance) | ~9–15 |
| 6-DOF Spatial Frame FEA | `spatial-frame-3d` | LINEAR_ELASTIC_FRAME | `src/engine/frame/` (281 KB: sparse LDL, fittings and junction mechanics, distributed loads, code stress, contact) | ~17–24 |
| Response spectrum | `response-spectrum-3d` | LINEAR_ELASTIC_FRAME | frame kernel with modes | 1 |
| Modal analysis | `modal-frame-3d` | LINEAR_ELASTIC_FRAME | frame kernel with modes | 5 |
| Contact history | `contact-history` | LINEAR_ELASTIC_FRAME | `contactHistory.js`, Coulomb friction, restart | 13 (contact) |
| Piping load cases | `piping-load-cases` | SCREENING | load-case kernel over the frame | 8 |
| Thermal Frame Screening | `gc3d-cantilever` | SCREENING | `src/engine/screening/gc3d.js` (same family as Simplified's GC3D) | 3 |
| Branch / Tee Screening | `branch-screening` | SCREENING | `screening/branchScreening.js` | 1 |
| 2D Planar Screening | `simplified-2d` | SCREENING | `screening/simplified2d.js` | n/a |
| (no UI entry) | `equipment-loads`, `piping-stress-project`, `continuous-span-lift-off`, rack solvers | various | `equipment/` (nozzleEval: vendorInteraction, mistShell), stress project, rack | 8 (equipment) |

**Validation records** are in `docs/IR-*-validation-record.md`, all dated 2026-12-08 under PCD PR #9. They record UI, DB and numerical checks done by running the committed sources in a V8 harness. The consolidated record says **blind independence was not established**, and that allowable tables and B31J factors are **not independently certified**. The pipe-span solver has five independent hand calculations. Treat the PCD solvers as **well-developed engineering tools that are not yet independently verified**.

**Count method:** the test-file counts above are files that mention the solver id or kernel name. They show how much the code is exercised, not that it is correct.

**Link already in place:** Simplified vendors an **old** PCD snapshot.
- Folder: `src/vendors/pipe-component-data`, vendored 2026-06-11.
- Scope: parsers and data only, no engine.
- Integrity: manifest with a sha256 per file, checked by `npm run check:pcd`.
- Rule: read-only downstream; fix upstream, then re-vendor.

### 3.3 Other owner repos relevant to "nozzle check etc."

| Repo | Local path | What | Relevance |
| --- | --- | --- | --- |
| reallakshman19/LAFEA-Empirical-WRC | `D:\CodeE\LAFEA and Empherical` (main d6bdc03, 2026-12-08) | **WRC 537 calculator**, plus a local FEA workbench (shell, trunnion, weld) | A fuller nozzle local-stress check than the MIST screen; candidate for the nozzle check |
| reallakshman19/LFEA | `D:\CodeE\LFEA` (main 0a6d08e, 2026-12-09) | Linear finite-element analysis | Where beam and stiffness solves belong for LOADCALC; not needed inside Simplified if PCD's frame is used |

## 4. Maturity, in short

This is my judgement from code size, tests, validation records and the UI. It is not a certification.

| Candidate | Maturity | Why |
| --- | --- | --- |
| PCD 6-DOF Spatial Frame FEA | **High** | Largest engine; sparse solver, fittings, junctions, distributed loads, code stress; most tests; IR records |
| PCD Physical force/flexibility (non-FEA) | **High** | Dedicated force-method engine; "Auto" recommends it for linear statics; IR records |
| PCD Piping load cases (+ contact/friction) | **Medium–high** | Multiple load states, contact with friction and restart; 8–13 test files; newer (R03–R06) |
| Simplified per leg GC3D (+ lumped variants) | **High, as empirical** | Most used in Simplified; parity-tested lumped variants; anchor movement and nozzle; Save/Open |
| Simplified Spatial Frame | Medium | Clean linear frame, but no contact, friction or code stress; a subset of PCD's frame |
| PCD Modal / Response spectrum | Low–medium | 5 and 1 test files; dynamic inputs; least proven |
| MIST nozzle screen (both repos) | Screening | One equation with legacy coefficients; vendor allowables are compared as given |
| WRC 537 calculator (LAFEA repo) | Medium–high | Purpose-built nozzle local-stress tool |

## 5. Recommendation: one 3D tab

**The shell is 3D Calc** (Simplified, React). It has:
- an interactive 3D canvas and a docked inspector;
- node and segment properties;
- Save/Open;
- the mock bar;
- the report pipeline into Reports;
- the method picker.

PCD's 3D Stress & Network has richer inputs: the Supports, Loads, Load cases and Properties tabs. Bring those in as inspector tabs, rather than moving users to a form-first screen.

**Methods in the one picker:**

| Group | Method | Source |
| --- | --- | --- |
| Empirical (the "1 matured empirical") | Per leg (GC3D), with Lumped GC and Lumped 2D Bundle as options | Simplified, today |
| Solver 1 | 6-DOF Spatial Frame (linear) | PCD `spatial-frame-3d`, vendored |
| Solver 2 | Physical force/flexibility (non-FEA) | PCD `physical-flexibility-cases`, vendored |
| Solver 3 | Piping load cases (multiple states, supports with contact and friction) | PCD `piping-load-cases` / `contact-history`, vendored |
| Advanced (kept, not promoted) | Modal, Response spectrum, Branch screening, Simplified's own Spatial Frame | PCD / Simplified |

**Shared checks for every method:**
- **Nozzle:** MIST plus vendor allowables (today). Add WRC 537 later from LAFEA-Empirical-WRC through the same vendor rule.
- **Flange:** Koves, P–T rating and gasket, at each flange component, with that flange's own loads.
- **Code stress:** from PCD's frame, where the method gives it.

**How to bring PCD in:** section 6 gives the full order of work, P1 to P9.

## 6. Plan: order of work, big items first

**The owner's instruction (2026-12-10):** "start with big ticket items, plan the sequence of operation".

So the plan runs:
- **First, the big items:** engine, adapter, the three solvers, and the supports and loads inspector.
- **Then the smaller finishing items:** flange checks, retiring the 3D Solver, folding Spatial Frame in.

**The plan is agreed but not started;** no code has been written. The next agent starts at P1.

### 6.1 What PCD's engine needs and returns

Read from PCD main `befecdb`, extracted read-only to `D:\CodeE\_cache\pcd-main`.

**Portable as it is:**
- Only `src/engine/**` (~1 MB) and `src/validation/**` are needed. Every import outside `src/engine` resolves into `src/validation`.
- No npm packages, no JSON imports, no Web Worker, no DOM, `window`, `localStorage` or Node APIs.
- No `data/` files are needed: the material curves are in JS (`props/materialCurves.js`).
- Type declarations exist: `src/engine/index.d.ts` and `src/validation/index.d.ts`.

**Entry point:**
- Call `createDefaultEngine().runSolver(id, input, {assets})` (`src/engine/index.js:28-56`). `pipeline.js:5-67` runs the input projector, the pre-rules, the solve, then the post-rules.
- Every result is wrapped as `{schemaVersion:'pipetools-solver-result/v2', methodId, status, isQualified, unitSystem, results, warnings, diagnostics, validation, residualMetrics, …}` (`contract.js:117-170`).
- Status values: CALCULATED, PASSED, SCREENING_ONLY, PARTIAL, FAILED, NOT_QUALIFIED, MISSING_DATA, UNSUPPORTED_GEOMETRY, UNDEFINED. The worst one wins.
- A solver that throws returns UNDEFINED, not an exception.

**The three chosen solvers:**

| Solver id | Kernel | Input | Main outputs |
| --- | --- | --- | --- |
| `spatial-frame-3d` | `solveSpatialFrameKernel` (`frame/solveSpatialFrame.js:183`) | `{geometry, settings}` | `nodeResults[id] {pointMm, displacement[6], reaction[6], fixed, springs, contacts}`; `elementResults[id] {localEndForces[12], localAxes, sectionRecovery, nominal/intensifiedMaxEquivalentStressMPa, governingPositionMm}`; `totalMassKg`, `globalEquilibrium`. No code stress. |
| `piping-load-cases` | `solvePipingLoadCasesKernel` (`frame/loadCases.js:65-115`) | `{geometry, cases, ranges, baseSettings}` | `cases[id] {status, category, frame, members}`. Members have `stressMPa, allowableMPa, ratio, codeStress`. B31.3 `codeStress` appears only with `codeEdition 'ASME B31.3-2022'`, for pipe and arc bends. Also `ranges`, `reactionSchedule`, `assessment`. |
| `physical-flexibility-cases` | `solveFlexibilityCases` (`flexibility/canonicalProject.js:139`) | `{geometry, baseSettings, cases, ranges}`; geometry must already be canonical mm | Nodes `{displacement[3], rotation[3], reaction[6]}`, a different shape from the frame. Member stations. Code results per member. |
| `contact-history` (kept as an option of load cases) | `solveContactHistoryKernel` (`frame/contactHistory.js:7-41`) | `{geometry, baseSettings, steps[]}` | Per step: OPEN/NORMAL/STICK/SLIP transitions, friction, dissipation. |

**Canonical geometry** (`adapters/graphToCanonical.js:146-159`):

| Part | Fields | Notes |
| --- | --- | --- |
| Root | `{unit:'mm', nodes[], segments[]}` | Passed straight through. |
| Node | `{id, x, y, z, restraint, meta}` | `restraint` is a preset: FREE, ANCHOR, VERTICAL, PIN, GUIDE_X/Y/Z or STOP_X/Y/Z. `meta.sketcherSupport.restraint {x,y,z,rx,ry,rz}` overrides the preset. |
| Node meta | `springs`, `movement`, `loads`, `massKg`, `contact(s)` | Springs in N/mm or N·mm/rad. `movement` is an imposed displacement in mm and fixes that direction. `loads` in N and N·mm. |
| Segment | `{id, startNodeId, endNodeId, type, material, diameter (OD mm), thickness (wall mm), meta}` | Types: PIPE, ELBOW/BEND, TEE, REDUCER (needs `outletOdMm/outletWallMm`), VALVE, FLANGE, RIGID. |
| Bend | `meta.arc {centerMm, normal, sweepRad}` | **No scalar bend radius.** Without an arc the bend is a straight chord, with a warning. |
| Contact | `{nodeId, axis or normal, sign, gapMm, frictionCoefficient, normalStiffnessNPerMm}` | One-sided. |

**Settings:**
- **Temperatures are in °F** (`tOperate`, `tInstall`). The alternative is explicit `thermalStrain` and `modulusMPa`. An unknown material with no modulus makes the solver throw.
- **Weight:** densities come from member meta or the project. **There is no default steel density; the result is PARTIAL without one.** Gravity defaults to −Z, `[0,0,-9806.65]` mm/s².
- **Pressure:** `{internalMPa, externalMPa, axialBasis}`.
- **Other settings:** `nodeOverrides`, `nodeLoadTerms`, `rigidLinks`, `wind`, `linearSolver`.

**Load cases:**
- Each case is a complete solved state `{id, category, settings, pressureMPa, allowableMPa, …}`. There is **no W/T1/P1 load-component algebra**.
- SUSTAINED and OCCASIONAL cases turn thermal and movements off.
- Ranges are `{id, from, to}`, computed as signed differences.
- PCD's UI defaults are OPE (thermal on), SUS (thermal off) and the range SUS→OPE (`pipetools/js/network3d/analysisInputs.js:19-21`).

**Equipment, nozzles and flanges** (`src/engine/equipment/`):
- `wrench3d.fromFrameReaction` returns −reaction, the pipe's load on the equipment. `fromFrameMemberEnd` cuts a wrench at a member end. `toNozzleLoads` resolves a wrench on nozzle axes.
- `nozzleEval.js` has `vendorInteraction`, `mistShell` and `flangeScreen` (Koves equivalent pressure).
- The P–T rating comes from the user, from asset tables, or from a generic B16.5 screening table. **There is no gasket lookup.** So Simplified's own lookups stay: `flange_ratings.json` and `gasket_dimensions.json` in `solveEquipmentProject.js:7-12`.

**Evidence in PCD:**
- Tests:
  - frame: `tests/engineering-foundation-c.test.mjs` (63 tests) and `ir-engineering-corrections.test.mjs` (81);
  - load cases: `shared-code-assessment`, `engineering-e07-e08`;
  - flexibility: `canonical-flexibility`, `physical-consumer-parity`;
  - contact history: only `engineering-foundation-e`.
- **Independent benchmarks B1–B6** (6-DOF cantilever, restrained thermal, reducer, rigid valve/flange, tee, elbow network) are in `src/validation/staticBenchmarkReferences.js`. They come with the vendored folder, so Simplified's CI can run them.

### 6.2 Gaps in 3D Calc that the plan closes

| Gap | Where | Fixed in |
| --- | --- | --- |
| No adapter from the 3D Calc store to canonical geometry (the model contract is a different shape) | `3dSimplifiedModelContract.js:190-239` | P2 |
| **The store marks every node fixed in x/y/z, free nodes included** | `AnalysisStore.js:63-72` | P2: the adapter derives restraints from node type and support type |
| **Simplified's own frame treats an `{x,y,z}` anchor as free to rotate** | `solveSpatialFrame.js:26` | P2: anchors fixed in all six directions |
| No bend-radius field; the SIF assumes LR | `AnalysisStore.js:37` | P2: LR 1.5D elbows generated as arcs |
| Every setter re-runs the analysis synchronously; too slow for FEA | `AnalysisStore.js:281-332` | P3: frame methods run on Run, in a worker |
| No support or restraint editor in 3D Calc (set in the Sketcher only) | `ComponentPanel.jsx:238-312` | P4 |
| Supports table shows only vertical reactions; the canvas has no deflected shape or reaction view | `ModelContractPanel.jsx:375-491`, `AnalysisCanvas` | P3 |
| No 3D Calc e2e spec in CI | `release-candidate.yml:91` | P3 |
| `check:pcd` not in CI | `package.json` | P1 |

**Reusable pieces:**
- `runEngineeringAsync.js` and `engineeringWorker.js`: a worker pattern.
- `frameSupportLoads.js:15-42`: store to frame geometry, with zero-length segments collapsed.
- `nozzleCheck.js`: WRC 107 axes, MIST and vendor checks.
- `solveEquipmentProject.js` and `equipmentLoads.js:55-75`: rating, gasket, `flangeScreen`.
- `calc3DProject.js`: Save/Open.
- `calcMethods.js:16-31`: the method list.
- The `LumpedRouteResultPanel` layout.

**Parity references already in Simplified:**
- BM-02: 40 nodes, 781 expected keys, independent oracle `BM-02/reference.mjs`.
- BM-13 and BM-14.
- The specialist samples.

They are built on Simplified's own simplifications: bilateral supports, no elbow flexibility. PCD's extra features must be switched off for a like-for-like comparison.

### 6.3 Order of work (one PR each in reallakshman19/Simplified_Analysis)

> **Replaced (2026-12-10):** the owner approved a new order, S0–S9, in [PLAN_3D_ONE_TAB_2026-12-10.md](PLAN_3D_ONE_TAB_2026-12-10.md), after an independent check of PCD. P1–P9 below are kept for reference only.

**Gate:** each phase starts only after the previous PR is merged on the owner's yes.

**Sizes:** L = several days of agent work, M = one to two.

**P1: Vendor the PCD engine (L)**
- **Branch:** `calc3d/p1-vendor-pcd-engine`, from main. It carries this handover.
- **Copy:** `src/engine/**` and `src/validation/**` from PCD `befecdb`, unedited, into a **new** folder `src/vendors/pcd-engine/`. The old parser/data snapshot in `src/vendors/pipe-component-data` (June 2026) stays as it is, so nothing that uses it changes.
- **Manifest:** `README-VENDOR.md` and `VENDOR-MANIFEST.json` (repo, commit, a sha256 per file of LF-normalised text, `treeSha256`), using the same algorithm as `scripts/pcd-vendor-check.mjs`.
- **New `scripts/vendor-manifest.mjs`** generates the manifest; there is no generator today.
- **New `scripts/pcd-engine-vendor-check.mjs`** checks the hashes and the exported API.
- **CI:** add that check, and the existing `check:pcd`, to `check:workflows`, so both run in CI.
- **New `tests/pcd-engine-smoke.test.js`:**
  - runs the four solvers on PCD's own small fixtures;
  - runs the B1–B6 benchmarks;
  - expects CALCULATED and values within each benchmark's tolerance.
- **Lint:** if ESLint, `syntax:strict` or `check:imports` fail on vendored code, exclude the folder in config. Never edit the vendored files.

**P2: Adapter and background runner (L)**

New `src/3d-analysis/pcd/toPcdGeometry.js`, following these rules:

| What | Rule |
| --- | --- |
| Restraints | Anchor fixed in all 6. Rest = vertical, on the store's `verticalAxis`. Guide = vertical plus lateral. Free, elbow and tee free. Use the Sketcher's per-direction restraint when present. Never use the store's normalised `restraint`. |
| Movement | `imposedMovement_in` → `meta.movement` in mm. |
| Gravity | From `verticalAxis` into `accelerationMmS2`. |
| Material and temperature | `modulusMPa` from `E_psi`; `thermalStrain = α·ΔT`. These are the same inputs GC3D uses, so methods compare fairly. |
| Densities | Steel, fluid and insulation from segments; 7850 kg/m³ default with a warning. |
| Pressure | `designPressure_barg` × 0.1 MPa. |
| Pipe sections | `od_mm` and `wall_mm` from the segment or `pipe_properties`. |
| Elbows | Trim the adjacent legs by R·tan(θ/2) and insert an ELBOW segment with `meta.arc`, R = 1.5 × nominal size (LR). An option turns this off. |
| Zero-length segments | Collapsed, as in `frameSupportLoads.js:15-24`. |

**Background runner:** new `src/3d-analysis/pcd/runPcdSolver.js` plus a module worker `pcdWorker.js`, on the same pattern as `runEngineeringAsync.js`. The engine loads by dynamic `import()`, so the 1 MB stays out of the main bundle. It runs synchronously under Node for tests.

**Tests:**
- the adapter rules;
- BM-02 through the PCD frame against Simplified's expected results, with PCD extras off. Target ≤ 0.5%, with every difference recorded;
- each 3D Calc mock in the weight case: the sum of vertical reactions equals the total weight.

**P3: Spatial Frame (PCD) as a 3D Calc method, end to end (L)**
- **Method:** `CALC_METHODS` gains `PCD_FRAME` ('Spatial Frame (6-DOF)', short 'Frame'). `calc3DProject` gains optional settings and stays at v1, so old files still open.
- **Running:** runs on Run, in the worker. Edits show "Results out of date — Run". GC3D stays instant.
- **Results:**
  - `FrameResultPanel`: status, warnings, maximum displacement, maximum stress;
  - Supports tab: six-component "load on support" (−reaction);
  - Stress tab: a member stress table;
  - Node inspector: displacement and reaction;
  - Canvas: element stress colours and a deflected-shape toggle;
  - Report: tables and the badge.
- **Nozzle:** the check takes **signed** loads from the frame's anchor reaction. A new `frameAnchorLoads` in `nozzleCheck.js` maps them to F_r, V_L, V_C, M_L, M_C and M_T.
- **CI:** add `e2e/3d-simplified-frame.spec.js` and the four existing 3D Calc specs to the e2e list in CI.

**P4: Supports and loads inspector (M–L)**
- **Node Properties** gains a support editor: preset, fixed/free per direction, spring, gap, friction, nodal force and moment. Anchor movement is already there.
- **New Load Cases panel:**
  - default OPE, SUS and EXP (range SUS→OPE);
  - optional occasional case;
  - per-case °F, pressure and fluid density.
- **Storage:** saved through Save/Open. Edits stay in 3D Calc, the same as anchor movement and nozzles.

**P5: Piping load cases with contact and friction (L)**
- **Method:** `PCD_LOAD_CASES`.
- **Supports:** rest supports become one-sided contacts with μ = the node's `frictionFactor`.
- **Code stress:** B31.3, with allowables from 3D Calc Sc, Sh and f, and the 3D Calc SIF.
- **Results:** support loads and code ratio per member, per case; the governing case shown in the panel and the report.
- **Contact history** stays as an Advanced option.

**P6: Physical force/flexibility (M)**
- **Method:** `PCD_FLEXIBILITY`, with the same inputs and cases.
- **Cross-check:** a "Frame vs Flexibility" comparison table. Both are linear-elastic, so they should agree closely.

**P7: Shared checks, the rest of step 4 (M)**
- **Flange check for every method,** at FLANGE components:
  - Koves (`flangeScreen`) with the rating from `flange_ratings.json` at the design temperature and the gasket from `gasket_dimensions.json`;
  - loads: frame methods cut a member-end wrench; per leg and lumped use the leg loads.
- **Nozzle check for all three solvers,** through the frame reactions.

**P8: Step 6, retire Pipe Solver › 3D Solver (M)**
- Follow the map in §2.2.
- Move the two flange e2e tests and PILOT-SAMPLE-3D-001 to 3D Calc.
- Keep the codec, so old `3d` files open in 3D Calc.

**P9: Fold Pipe Solver › Spatial Frame and Equipment Loads into 3D Calc (M)**
- Simplified's own frame becomes the Advanced method `SIMPLIFIED_FRAME`.
- Equipment connections read 3D Calc frame results.
- Modal and response spectrum come later, as Advanced methods.

**Rules throughout:**
- **No method is dropped.** GC3D, Lumped GC, Lumped 2D Bundle, branch screening and Simplified's own frame all stay; less mature ones move under Advanced.
- **Vendored files are read-only.** PCD fixes go upstream first (owner's yes for any PR there), then re-vendor.
- **LOADCALC is untouched.**

### 6.4 Verification, every phase

- **Unit tests:** `npm run check:full`, then `git checkout -- reports/`. New tests are listed in `check:workflows`.
- **CI:** `certify` green on the head commit before a merge.
- **Browser:**
  - Start preview `simplified-dev` on port 5182 and open 3D Calc.
  - Load the L-bend, ten-leg and BM-01 mocks.
  - Choose the new method and press Run.
  - Read `window.useAppStore.getState().activeReportContext.result`.
  - Check the status, the sum of reactions against the weight, the nozzle ratio, and that Save/Open round-trips.
  - Screenshot for the PR.
- **e2e:** run locally with the 5182 config copy, then confirm in CI once added.
- **Engineering sense check, recorded in each PR (not asserted as equal):** on the L-bend and ten-leg mocks, GC3D thermal results should be conservative compared with the frame. Record the ratio.

## 7. Decisions

**Settled by the owner's "start with big ticket items, plan the sequence of operation" (2026-12-10):**
- Big items first, in the order of §6.3. Flange checks (P7) and step 6 (P8) come after the solvers.
- The three solvers are Spatial Frame, Piping load cases and Physical flexibility, from PCD's engine, vendored into Simplified.

**Still open:**
1. **Approve P1 to start.** It vendors the PCD engine on a new branch, then a PR, on the owner's yes.
2. **PCD's own 3D Stress & Network tab:** keep it, or point it at Simplified once Simplified has the same methods.
3. **Nozzle check:** add WRC 537 from LAFEA-Empirical-WRC as a second nozzle method next to MIST (after P7).
4. **This handover:** commit it to Simplified's `docs/` with P1. It is uncommitted now.

## 8. Working notes

**Environment:**
- Cache, temp files and logs go under `D:\CodeE\_cache\`:
  - `npm_config_cache=D:/CodeE/_cache/npm`;
  - `TMP`/`TEMP=D:/CodeE/_cache/tmp`;
  - Playwright output to `D:/CodeE/_cache/tmp/pw-out`;
  - Playwright uses the installed Chrome: `PLAYWRIGHT_BROWSER_CHANNEL=chrome`.
- Simplified files are CRLF. Edit with scripts that keep `\r\n`, and assert a single match before replacing.

**Running checks locally:**
- The dev server runs on port 5182 (preview config `simplified-dev`).
- For e2e, copy `playwright.config.js` with 5173→5182 and the reporter set to `line`, run the specs, then delete the copy.
- `npm run check:full`, then `git checkout -- reports/`, because the full check rewrites the benchmark reports.

**Git and GitHub:**
- Push with `git -c credential.helper= -c "credential.helper=!gh auth git-credential" push -u origin <branch>`.
- Open a PR with `gh pr create --repo reallakshman19/Simplified_Analysis --body-file …`. The PR body ends with the Claude Code line; commits end with the Co-Authored-By line.
- Wait for CI: `gh pr checks N --watch`, then `gh pr view N --json headRefOid,statusCheckRollup`.
- Merge with `gh pr merge N --merge --match-head-commit <sha>`.

**Browser checks:**
- Read results from `window.useAppStore.getState().activeReportContext.result`.
- Set React inputs with the native value setter plus `dispatchEvent`.

**LOADCALC:**
- On branch `b3-bm01-second-model`.
- Its local `.claude/launch.json` is modified and must never be committed.
