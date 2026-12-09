# Plan: one 3D tool (merge Pipe Solver › 3D Solver into 3D Calc)

Owner ask (2026-12-07): "integrate features of 3D solver with 3D calc. we do not require two 3D analysis solvers."
Rule kept: every calculation method stays, side by side (methods move; none is dropped).

## What each has today

| Feature | Pipe Solver › 3D Solver (`ExtendedSolver.js`, `DashboardView.jsx`) | 3D Calc (`solveGC3D`, `AnalysisTab`) |
|---|---|---|
| Model | one route, exactly 2 anchors, picked by hand | any network: tees, several anchors, PCF / Sketcher / BM-01 / mocks |
| Flexibility | **lumped**: per axis, bending leg = sum of all perpendicular runs | **per straight leg** (between direction changes), node SRSS |
| Movement | \|net anchor-to-anchor\| × e + **boundary (nozzle) movement** | net between anchors (L³/I share) or total run |
| Force | F = 3EIδ/L³ (× 1+μ for 2D Bundle) | F = 12EIΔ/L³ |
| Stress | S = 3EDδ/L² | Sb = 3EDΔ/L² (same), SIF optional |
| Short drops ≤ 3 ft | ignored | counted |
| Method choice | Guided Cantilever + MIST + Koves, or 2D Bundle (friction) | expansion rule; support-load method |
| Nozzle check | **MIST shell shakedown, vendor nozzle loads** | none |
| Flange check | **Koves leakage, P–T rating, gasket** (anchor 1 only) | none (flanges are modelled, not checked) |
| Material data | Config & DB tables, interpolated at T | material library at design T |
| Corrosion / mill tol. | yes | yes |
| Tees | rejected | Branch Screening |
| Support loads | none | equal share / three-moment / frame |
| Save / open project | yes (`3d` variant) | via Sketcher |
| Validation | 4 × 3D browser cases ×2 methods, PILOT-SAMPLE-3D-001, analytical fixtures | 37 benchmarks, BM-01, 3D e2e |

**Finding to settle first:** the 3D Solver's force uses 3EI (free cantilever) while its stress uses the guided-cantilever moment (6EIΔ/L²). Its anchor forces are therefore ¼ of what its own stress implies, and ¼ of 3D Calc's. Proposal: keep both, labelled "3EI (Pipe Solver legacy)" and "12EI (guided)", with the guided one as the default and the difference shown in the report.

## Target

3D Calc is the only 3D tool. Pipe Solver keeps Workspace, 2D Solver, Pipe Rack, Equipment Loads, Spatial Frame, Config & DB, Debug. The 3D Solver engine stays as one selectable method inside 3D Calc. It is not deleted.

## Steps (one PR each, each green and merged before the next)

1. **Parity harness (no UI).** An adapter feeds a 3D Calc model into `runExtendedSolver`. Tests run the 3D Solver's fixtures (3d-l, 3d-z, 3d-u, 3d-ten-leg, PILOT-SAMPLE-3D-001) both ways and pin today's numbers.
2. **Method selector in 3D Calc:** "Per leg (GC3D)" | "Lumped route (Guided Cantilever + MIST)" | "Lumped route (2D Bundle, friction)". Add the force convention (12EI / 3EI) and the short-drop filter as options. Lumped methods need two anchors and will say so. Parity tests must match step 1 exactly.
3. **Boundary movement:** an anchor node can carry an imposed movement (nozzle growth X/Y/Z). It is used by every method.
4. **Nozzle and flange checks:** MIST shell shakedown at anchors marked as vessel nozzles, with vendor allowables. Koves leakage, P–T rating and gasket run at every flange component, using that flange's own leg moment and force rather than anchor 1 only. Results show in the Inspector and the report.
5. **Project, mocks, reports:** Save/Open covers 3D Calc. Old `3d` Pipe Solver project files open in 3D Calc (codec migration with a test). The four 3D mocks join the 3D Calc mock bar. Report method labels carry over.
6. **Retire the 3D Solver sub-tab.** Remove it from the Pipe Solver UI and show a one-line pointer to 3D Calc for one release. Move the validation matrix's 3D cases and PILOT-SAMPLE-3D-001 to 3D Calc. Regenerate the reports, update the nine-tab registry and docs, and add the 3D Calc e2e specs to CI in the same PR.

Progress: step 1 merged (Simplified_Analysis#20). Step 2: method selector in the 3D Calc toolbar and Params drawer; lumped methods take one pipe size, schedule and material, and report the pipe stress check per axis (nozzle and flange checks follow in step 4); merged (Simplified_Analysis#21). Step 3: an anchor node carries `imposedMovement_in {x, y, z}`, set in Node Properties. Per leg, net rule: each anchor-to-anchor path absorbs |α·ΔT·net − (m_end − m_start)|; total-run rule: adds the largest relative anchor movement per axis (conservative). Lumped: the 3D Solver boundary movement is set so δ = |net·e + m1 − m2|. Step 4, nozzle part (owner 2026-12-08: nozzle only; flange checks later): an anchor marked as a vessel nozzle (Node Properties) carries vessel OD, wall, nozzle OD, nozzle and vessel axes, shell allowable and optional vendor allowables F_r, V_L, V_C, M_L, M_C, M_T. Loads at the nozzle: per leg, shear and moment from the leg at the anchor and axial force from the legs at its far end; lumped, the route force per axis and M = S·Z across the anchor pipe. MIST (the 3D Solver's shell screen) runs with these piping loads; a MIST or vendor ratio over 1 fails the calculation. Results show in Node Properties and the report. Merged (Simplified_Analysis#23). Step 5: 3D Calc Save/Open (`3d-calc-project-v1`: model with anchor movement and nozzle data, parameters, method and settings). Old Pipe Solver `3d` projects open in 3D Calc on the lumped method they used, 3EI, with the same per-axis results (tested for all four fixtures, both methodologies); boundary movement becomes anchor 2 movement; vessel data becomes a nozzle at anchor 1, its vendor nozzle loads the vendor allowables; flange data is not used. The four 3D Solver fixtures are in the 3D Calc mock bar. The Model & Screening badge and the report name the method used.

Done when: one 3D tab; every former 3D Solver result is reproducible in 3D Calc with the same numbers (parity tests); old project files open; CI covers the 3D Calc e2e.

## Decisions for the owner

1. Force convention: keep both 3EI and 12EI, with 12EI as the default? (proposed: yes)
2. Default method when 3D Calc opens: per leg (GC3D)? (proposed: yes; the lumped methods are selectable)
3. Retire the 3D Solver sub-tab only at step 6, after parity? (proposed: yes)
