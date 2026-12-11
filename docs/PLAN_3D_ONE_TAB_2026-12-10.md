# Plan: one 3D tab in Simplified, using the best solvers, UI and data (2026-12-10)

Owner approved 2026-12-10. It replaces the order of work (P1–P9) in [HANDOVER_3D_SOLVERS_2026-12-10.md](HANDOVER_3D_SOLVERS_2026-12-10.md) §6.3; the rest of that handover still holds.

## Context

The owner wants one 3D tab with three mature solvers, one mature empirical method, and shared nozzle, flange and stress checks. The current plan is `D:\Simplified_Analysis\docs\HANDOVER_3D_SOLVERS_2026-12-10.md` §6, steps P1–P9. The owner asked:
1. Is PipeComponentData (PCD) really mature? Check it independently.
2. Is that plan robust?
3. Re-plan so the port is optimised: best solvers, best UI, best data, least new code.

All checks below were read-only, on 2026-12-10. PCD main is still `befecdb`, the same as the snapshot at `D:\CodeE\_cache\pcd-main`.

## 1. Independent check of PCD: the maths passes

- **Hand checks through `runSolver` match closed form to about 1e-14:**
  - cantilever PL³/3EI = 3.784 mm, and PL;
  - self-weight reaction w and moment wL²/2;
  - two spans 3/8, 10/8, 3/8 wL (623.6 / 2,078.8 / 623.6 N). Frame, flexibility and load cases (SUS and OPE) all agree;
  - restrained thermal E·A·α·ΔT = 877,071 N;
  - guided cantilever 12EIΔ/L³ = 3,303 N.
- **Benchmarks:** B1–B6 pass (max error 5.7e-6). PCD's own runner passes 16/16, but PCD wrote those expected values itself, so they are not independent.
- **PCD's own tests:** 370/370 engine tests pass.
- **It is portable:** `src/engine` + `src/validation` total 764 KB in 146 files, with no packages and no browser code. The app must supply the pipe and component tables.
- **Traps the converter must guard** (each is silent today):
  - temperatures are in °F;
  - no density means zero weight (result PARTIAL);
  - an ELBOW with no arc is solved as a straight chord, yet reported CALCULATED;
  - the per-direction restraint overrides the ANCHOR preset, so rotations must be set;
  - PARTIAL is common and is not a failure;
  - the flexibility solver accepts only canonical geometry.
- **Frame and flexibility share property code**, so their agreement is consistency, not independent proof.
- **Upkeep cost:** the code is dense one-line style with weak types. Fix upstream first.

**Best solvers:**
- PCD Spatial Frame, Physical flexibility and Piping load cases (with contact and friction).
- Simplified's **per-leg GC3D**, **branch screening** and **lumped** methods are more complete than PCD's versions: keep them, don't port those.
- The LOADCALC three-moment code stays; it is LOADCALC's own reference.

## 2. Verdict on the handover plan: right direction, weak order and checks

1. **A live bug has no phase.** 3D Calc's Frame support-load method pins anchors (`src/3d-analysis/solvers/frameSupportLoads.js:30-35`), which moves loads by about 5% on an L-bend and raises a mechanism warning.
2. **The groundwork is buried in big phases.** Every edit re-runs every method synchronously, and Frame is solved at least twice (`AnalysisStore.js:533-623`, `supportLoadCompare.js`). The app is one 3.73 MB chunk with no lazy tabs. Methods are if/else in 5+ files. `calc3DProject.js` throws on an unknown method.
3. **Two PCD copies would drift.** P1 keeps the old `src/vendors/pipe-component-data`, which carries a local regex patch (`fromUxmlXml.js:51,58`) that is not in PCD.
4. **"No data needed" is wrong** for valves, flanges and gaskets. P7 keeps Simplified's gasket table, where G = the raised-face OD. A G that is too big makes the Koves check **unconservative**.
5. **P5 would block on allowables.** PCD's code stress needs Sc(T), a range allowable, an occasional allowable, a source and allowances. 3D Calc has one flat value, and no repo has B31.3 Table A-1.
6. **Solver and data changes are mixed** (elbow arcs come in with the new solver), so a before/after table can't say what moved the numbers.
7. **The acceptance checks lean on PCD's own fixtures** and on Σreaction = weight, which any solver in equilibrium passes. The truly independent checks are:
   - the hand cases above;
   - the BM-02 oracle `benchmarks/samples/BM-02/reference.mjs`, which has its own solver;
   - three-moment for lift-off.
8. **Nothing defines how PARTIAL shows in the UI**, and there are no guard tests for the traps.

## 3. Best data and best UI (from the three-repo comparison)

**Data:**
- **PCD is the single source** for:
  - pipe sizes (`data/normalized/pipes.json`, 489 rows, 18 schedules);
  - E and α vs T (`src/engine/props/materialCurves.js`, 47 materials);
  - flanges (B16.5 150–2500, B16.47);
  - valves (1,561 rows);
  - gaskets (`gaskets-expanded.json`, 675 rows);
  - fittings (B16.9 and B16.11);
  - SIF (App D and B31J).
- **LOADCALC keeps** per-line fluid and insulation with evidence and approval, the piping-class walls and corrosion allowance, and its ESDV/XCV instrument-valve weights.
- **Gaps in every repo:** B31.3 A-1 allowables, other B16.5 material groups, spring tables, WRC curves.
- **Simplified bugs to retire:**
  - four pipe-size tables;
  - the gasket G error;
  - fixed E 27e6 psi and α in the store;
  - `spl2_database.js` holds mm values under an `od_in` key.

**UI:**
- **The shell is Simplified 3D Calc:** react-three-fiber canvas, inspector, Save/Open, mock bar, report pipeline.
- **Rebuild in React from PCD `pipetools/js/network3d`:** support editor, load-case editor, deflected shape, stress colours, paged result tables, cancellable run.
- **Rebuild from LOADCALC:** plain-word issues, the support load schedule export, the accuracy view, and "value + evidence + approved" cards.

## 4. New order of work (one PR each in reallakshman19/Simplified_Analysis unless marked)

Each phase starts on the owner's yes, and its PR is merged on a yes after CI `certify` passes.
**Critical path:** S0 → S1 → S2 → S3 → S4 → S6. U1 runs alongside S0–S1, and S5 alongside S4.

### S0: Anchor fix and CI safety net (S)
- **Fix:** in `frameSupportLoads.js`, an anchor holds all six directions.
- **CI:** add `check:pcd` and the existing specs `e2e/3d-simplified-{support-loads,calc-method,project,nozzle,mock-models}` to `.github/workflows/release-candidate.yml:91`.
- **Docs:** commit this plan, replacing handover §6, plus the handover itself.
- **Tests:**
  - before/after table: L-bend A 1,823→1,915 N, C 2,384→2,292 N, plus the ten-leg and BM-01 mocks;
  - fixed-fixed beam: wL/2 and wL²/12;
  - the mechanism warning is gone.

### S1: Groundwork, no numbers move (M)
- **Method registry:** new `src/3d-analysis/methods/registry.js`. Each method has an id, a group (Empirical / Solver / Advanced), a run mode (instant or on Run), a lazy `load()` and a panel. `calcMethods.js` and `supportLoadMethods.js` keep their exports and read from it.
- **Save/Open:** `calc3DProject.js` opens a file with an unknown method on the default, with a warning.
- **Store split:** run, stale flag and revision move into `store/runSlice.js`, out of `AnalysisStore.js` (904 lines). Results are computed once per revision, so the panel and the compare table reuse one solve.
- **Background runner:** `run/runInWorker.js` + `methodWorker.js`. It uses dynamic `import()`, can be cancelled, and has a sync path under Node. The pattern comes from `src/core/solvers/frame/runEngineeringAsync.js`.
- **Smaller download:** `React.lazy` for the 3D tab (`App.jsx:8`), and `manualChunks` for three/r3f in `vite.config.js`.
- **Plain-word status:** PARTIAL shows as "calculated; missing: …".
- **Tests:** zero diff on benchmarks and reports; one solve per edit; bundle sizes recorded.

### U1: Upstream PCD PR (S, reallakshman19/PipeComponentData)
- Apply the `fromUxmlXml.js` regex patch, with a test.
- Point the loader's GASKET entry at `gaskets-expanded.json`; keep `gaskets.json` for the `db-phase-30` gate.
- Optional: export `wrench3d`, `nozzleEval` and `resolveCodeAllowable`, and delete the dead `frame/memberAssembly.js`.

### S2: One PCD vendor folder (M, after S1 and U1)
- **Copy:** `src/vendors/pcd/` at the U1 commit. It holds engine, validation, db, the needed parsers, and the needed `data/normalized` families, loaded lazily in the worker.
- **Replace the old copy:** delete `src/vendors/pipe-component-data` and repoint its 3 importers (`pcdCanonicalToAppCanonical.js`, `pipeDataComponentSource.js`, `pipeDataComponentDimensions.js`).
- **One gate:** `src/3d-analysis/pcd/pcdApi.js` is the only file that imports from the vendor folder.
- **One generic check:** `scripts/vendor-manifest.mjs` + `scripts/vendor-check.mjs`, covering the LOADCALC vendor folders too, with LF-normalised sha256.
- **Tests:** new `tests/pcd-hand-cases.test.js` (the §1 hand cases), B1–B6, the hash check; parser tests unchanged.

### S3: PCD Spatial Frame as a 3D Calc method (L)
- **Converter:** `src/3d-analysis/pcd/toPcdGeometry.js`, with guard tests for each trap:
  - restraints come from the support type and flags, never the store's normalised restraint;
  - explicit `modulusMPa` and `thermalStrain` use the same E and α as GC3D;
  - masses come from `src/3d-analysis/solvers/segmentMass.js`;
  - elbows are chords by default, with a note;
  - movement is in mm, and gravity follows `verticalAxis`.
- **Methods:** `PCD_FRAME` joins the Solver group, and "Frame (PCD)" becomes a support-load option. Simplified's own frame moves to Advanced as an independent cross-check; it is not dropped.
- **UI:** result panel, six-component support loads, node inspector values.
- **Nozzle:** the check takes signed anchor loads into `src/core/solvers/gc3d/nozzleCheck.js`.
- **Tests:**
  - BM-02 against `reference.mjs` within 0.5%;
  - the hand cases through store-shaped mocks;
  - cancel;
  - new `e2e/3d-simplified-frame.spec.js`, added to CI;
  - record the GC3D/Frame ratio.
- **S3b**, if the PR grows past about 800 lines: deflected shape and stress colours.

### S4: Supports and load-case inspector (M–L)
- **Support editor:** preset to six flags, spring, gap, friction. Split `ComponentPanel.jsx` while touching it.
- **Contract fix:** rest holds vertical only; guide holds vertical plus lateral. Before/after table.
- **Load-case editor:** PCD's case shape, with OPE, SUS, EXP = SUS→OPE, and an optional OCC. Temperatures carry a unit tag. Save/Open stays v1 with added fields.
- **Tests:** round trip; guide set in the editor gives 12EIΔ/L³; spring share by hand.

### S5: One data source for 3D Calc (M; numbers move; can run alongside S4)
- **Catalog:** `src/3d-analysis/db/catalog.js` loads PCD catalogs lazily.
- **Switches:**
  - E and α vs T from `materialCurves`, for every 3D Calc method;
  - pipe sizes from `pipes.json`;
  - `weightDefaults.js` onto PCD rows (LOADCALC weights kept for ESDV/XCV only);
  - gasket G from `gaskets-expanded`.
- **Allowables card:** per material, Sc(T), f, source and approved (the LOADCALC pattern). Until it is filled, ratios show "needs allowables".
- **Clean-up:** duplicate `GC3DSIFEngine.js` and `GC3DUnitConverter.js` become re-exports; delete the dead `src/3d-analysis/GC3DCalcEngine.js`.
- **Tests:** before/after tables for GC3D, Frame, support loads, nozzle and flange.

### S6: Piping load cases with contact, friction and B31.3 (L)
- **Method:** `PCD_LOAD_CASES`. Rest supports become one-sided contacts with the node's μ. Elbows are LR arcs, with a toggle.
- **Code inputs** built by Simplified:
  - S_A = f(1.25Sc + 0.25Sh);
  - occasional = 1.33Sh;
  - allowances;
  - edition.
- **Contact history** moves to Advanced.
- **Tests:**
  - lift-off vs `threeMomentSupportLoads` (independent);
  - S_L = PD/4t + iM/Z by hand;
  - guided S_E with i = 1;
  - friction μN.

### S7: Physical flexibility (M)
- Same inputs and cases. A "Frame vs Flexibility" table labelled consistency, not independent.

### S8: Shared checks (M)
- **Flange check** at every FLANGE: Koves, P–T and gasket. Solvers use PCD `fromFrameMemberEnd`; the empirical methods use leg loads.
- **Shims:** `src/core/solvers/equipment/equipmentLoads.js` and `solveEquipmentProject.js` become re-exports of PCD.
- **Nozzle check** for every solver.
- **Tests:** BM-05 before/after; a Koves hand case.

### S9: Retire Pipe Solver › 3D Solver and fold in Spatial Frame / Equipment Loads (M, 1–2 PRs)
- As the handover's §2.2 map. Move the two flange e2e tests and PILOT-SAMPLE-3D-001 to 3D Calc. Keep the `3d` codec.
- **Done.** S9a (#41): the 3D Solver's Koves flange screen at 3D Calc nozzles, vendor combine rule and signed limits; old vendor nozzle loads are loads, not limits (owner). S9b: typed nozzle loads (so the 3D Solver's MIST with vendor loads is reproduced), the sub-tab retired (Pipe Solver opens `3d` projects in 3D Calc; a stale `3d` sub-tab shows a notice with "Open this model in 3D Calc"), its browser checks moved to `e2e/3d-calc-former-3d-solver.spec.js` and PILOT-SAMPLE-3D-001 to 3D Calc. Spatial Frame and Equipment Loads stay in Pipe Solver (owner). Deferred: `equipmentLoads.js` as PCD re-exports (key names differ).

### Side step: UXML import (geometry from GLB-PCF-2.5-Editor, owner request 2026-12-11)

- Draft the route in reallakshman19/GLB-PCF-2.5-Editor, use its **Export UXML**, then **Import UXML** in 3D Calc. Geometry, sizes and supports only; loads, temperatures and settings stay in 3D Calc.
- Reader: `src/core/geometry/adapters/uxmlToCanonical.js` on PCD's `fromUxmlXml`. Pipes are the route; elbows drawn over a corner are not added again (3D Calc bends there); PCF-style elbows become their legs; inline parts cut the pipe; supports cut the pipe at their point. Size from bore + SCHEDULE (STD if none, with a note).
- Supports (`uxmlSupports.js`): ANCHOR, REST, GUIDE / REST+GUIDE, SPRING (rate to enter), LINESTOP adds the pipe axis; the REST gap is kept. An unknown kind stays a free point with a note.
- Tests: `tests/uxml-import.test.js` on two files written by the editor's own export code (a drafted route and a PCF-style scene); `e2e/3d-simplified-uxml-import.spec.js` in CI.

### S10: Modes (PCD) in Advanced (M; a new result, no existing number moves)

- **Solver:** PCD `modal-frame-3d` (`engine/frame/modalAnalysis.js`), already vendored. Frame stiffness and consistent mass, about the supports as modelled; frequency, period, mode shape and effective mass per axis. N, mm, tonne.
- **Mesh:** PCD uses one element per segment, and one element per span gets the higher modes wrong (3 m cantilever f2: 178.7 Hz on one element, 113.1 Hz by hand). Straight pipe is cut into pieces of at most 300 mm (at least 4) for modes only; elbow arcs stay whole.
- **Hand checks** (6" Sch 40, 3 m; Blevins Table 8-1):

| Case | Hand | Modes (PCD) |
|---|---|---|
| Cantilever f1 = (1.8751²/2π)·√(EI/mL⁴) | 18.054 Hz | 18.054 Hz |
| Cantilever f2 = (4.6941²/2π)·√(EI/mL⁴) | 113.144 Hz | 113.148 Hz |
| Simply supported f1 = (π/2)·√(EI/mL⁴) | 50.68 Hz | 50.68 Hz |
| Simply supported f2 = 4·f1 | 202.72 Hz | 202.74 Hz |
| Simply supported mode 1 effective mass = (8/π²)·mL | 81.06 % | 81.06 % |

- **Wiring:** `solvers/pcdModal.js`, task `pcd-modes`, `store/runModes.js`, `model/modesSettings.js`, `ModesPanel.jsx`. Runs only on "Run modes", in the worker.
  - Mass: the SUS weights with the weight defaults. Rests and guides hold both ways (linear). No heat or pressure stiffening.
  - Settings saved with the project: mode count (6) and the low-frequency limit (4 Hz, owner's choice 2026-12-11, editable per project). A mode below it is flagged.
  - Report: a "Modes (PCD, Advanced)" table in the 3D Calc Markdown/JSON export when the modes are for the model as it is.
- **Tests:** `tests/calc3d-modes-pcd.test.js` (hand cases, flag, mesh, worker, store, Save/Open, report); `e2e/3d-simplified-modes.spec.js` (in CI).
- **Next, S11:** response spectrum (PCD `response-spectrum-3d`) on these modes, with a spectrum input card.

**Later, in Advanced:** response spectrum (S11), WRC 537 (from LAFEA-Empirical-WRC), PCD gc3d.

## 5. Rules throughout
- No method is dropped. Vendored files are read-only, and fixes go upstream first. LOADCALC is untouched.
- Every PR that moves a number carries a before/after table.
- Files touched past 150 lines are split in that PR only.
- Cache, temp files and logs go under `D:\CodeE\_cache\`. Simplified files are CRLF.

## 6. Owner decisions (asked at the phase that needs them)
1. **U1, upstream PCD PR:** recommended yes.
2. **Allowables source:** recommended a per-project card from the piping class or the owner's code book. Don't ship an A-1 table that can't be verified here.
3. **Let S5 move published GC3D and nozzle numbers** (E/α vs T, gasket fix): recommended yes, with tables.
4. **Elbow model:** recommended chords in Frame, for parity with BM-02 and GC3D; LR arcs in load cases; a toggle per model.

## 7. Verification, every phase
- **Unit tests:** `npm run check:full` with `npm_config_cache=D:/CodeE/_cache/npm`, then `git checkout -- reports/`.
- **CI:** `certify` green on the head commit before any merge, with `--match-head-commit`.
- **Browser:** preview `simplified-dev` (port 5182), 3D Calc. Load the L-bend, ten-leg and BM-01 mocks, pick the method, Run.
  - Read `window.useAppStore.getState().activeReportContext.result`.
  - Check status, reactions vs hand values, the nozzle ratio, and that Save/Open round-trips.
  - Take a screenshot for the PR.
- **Independent checks are the gate:** hand cases, the BM-02 oracle, and three-moment for lift-off. PCD-vs-Simplified-frame and Frame-vs-Flexibility are reported as consistency only.
