# LOADCALC ⇄ Simplified: what to port, both ways (2026-12-05)

Owner's idea: Simplified (trainee/designer, UI input, scratch or import) takes LOADCALC's
**mature logic**; LOADCALC takes Simplified's **data tables (DB)**.
LOADCALC at e420801 (main). Simplified at 4021bed (`ui/workstation-redesign`). Nothing changed yet.

## A. LOADCALC → Simplified (logic)

| # | What | LOADCALC file | Simplified today | Gain | Size |
|---|---|---|---|---|---|
| A1 | **Three-moment support loads** (continuous span, lift-off) | `src/core/empirical-continuous-span/index.js`: 286 lines, pure, no imports | 3D Calc splits each pipe's weight equally between its end supports (`R = W / count`, "no span continuity") | Hand case below: middle support 20 % low today | S |
| A2 | **Weights**: pipe/fluid/insulation formulas + **valve and flange weight table** (2,019 rows, 18 types, ratings 150–2500) | `calc-workspace/engineering-loads/formulas/elementWeightFormulas.js`, `src/master-data/wtValveweights.json` | Component DB has **no weights**; sample model shows weights "Unresolved" | Insert Valve / Flange gets a real weight; loads resolve | S–M |
| A3 | **Guide lateral as a range** 3EIΔ/L³ (lower) to 12EIΔ/L³ (upper), labelled SCREENING | `support-sites/support-guide-lateral-loads.js` | 2D Solver shows one force from 3EI only (4× below the guided value) | Answers the force question honestly | M (adapt) |
| A4 | Friction μ·N at sliding supports | `support-sites/support-friction-loads.js` | none in 3D Calc | Horizontal support loads | S |
| A5 | **Plain-word issues, one button each**, codes under "details" | Load Calc step states (AGENT-SPEC 6.9) | Raw codes (`GC3D_PIPE_SECTION_MISSING` × 4) | Trainee can act on them | M (React redo) |
| A6 | Support load schedule: CSV / XLSX / print | `workspace/report/support-load-schedule*.js` | PDF export pending (HP-10) | A report a trainee can hand in | M |
| A7 | Continuity check (gaps, broken pipe, open line ends) | `workspace/routes/continuity-model.js` | PCF import diagnostics only | Import errors caught early | L, later |

**Hand check for A1**: two 6 m spans, 12 kN total.
LOADCALC solver gives 2,250 / 7,500 / 2,250 N = 0.375 / 1.25 / 0.375 × wL (textbook, run in Node).
Simplified's equal share gives 3,000 / 6,000 / 3,000 N: middle 20 % low, ends 33 % high.

## B. Simplified → LOADCALC (data)

| # | What | Simplified file | LOADCALC today | Gain | Size |
|---|---|---|---|---|---|
| B1 | **Thermal expansion table**, carbon steel + austenitic SS, −325 to 700 °F, in/100 ft from 70 °F | `src/calc-extended/db/expansion_coefficients.json` | `thermalExpansionTable` is an **empty placeholder**, so one α = 1.17×10⁻⁵ /°C is used | See hand check below | S |
| B2 | **E by temperature** (CS, SS) | `src/calc-extended/db/modulus_elasticity.json` | One E = 203,000 MPa at all temperatures | Guide and push bounds use hot E | S + new Project Data field |
| B3 | **A second model** + a stiffness reference: 15 benchmark models (BM-07 Z with valve, BM-08 U loop …), PCF import, frame-solver results | `src/benchmarking/`, `src/core/geometry/adapters/pcfToCanonicalGeometry.js` | Only 1885S; the "second model" question is still open | A non-client second model, and a reference file for the Accuracy step (as an outside file, like CAESAR II, never inside the Run) | L |
| B4 | Pipe schedule table B36.10 (DN → OD, wall) | `src/core/geometry/pipeSchedules.js` | Piping class file covers it | Fallback only | low |

**Hand check for B1** (carbon steel, installed at 21 °C):
- 21 → 149 °C: 1.823 in/100 ft → mean α 1.187×10⁻⁵ /°C, 1.4 % above today's 1.17×10⁻⁵.
- 21 → 309 °C (1885S Line List T2): 4.486 in/100 ft → mean α **1.298×10⁻⁵ /°C, 10.9 % above**.
  So 1885S thermal growth (movement, guide and push bounds) would rise about 11 %.
  Vertical loads (ACCURATE) do not change.
- Missing: SA825 (1885S uses it). Source of the table is not written in the file
  (values match ASME B31.3 Table C-1 at 300 °F); owner to confirm the source.

## Reusing PR #5 (draft, 55 commits, +27k lines, head 4021bed)

All new work branches **from PR #5's branch**, not from main, and stacks on it.
PR #5 already holds most of the structure the ports need:

| PR #5 piece | File | Reused for |
|---|---|---|
| **Frame solver** (planar + 6-DOF spatial, sparse, in a cancellable worker) | `src/core/solvers/frame/solveSpatialFrame.js` | (1) Replace 3D Calc's equal share for trainees, no port needed. (2) Outside **stiffness reference file** for LOADCALC's Accuracy step (never inside the Run). |
| Property tables + interpolation with out-of-range warnings | `src/core/engineering-data/screeningProperties.js` | Visible E and α defaults for trainees; the B1/B2 CSV for LOADCALC |
| Settings layers default → project → case → component, keeps where each value came from | `src/core/settings/resolveFrameSettings.js` | "Default, change if needed"; LOADCALC weights enter at the default layer |
| Result tied to its inputs (CURRENT / HISTORICAL) | `src/core/solvers/calculationRevision.js` | Out-of-date marker, as in LOADCALC |
| Sample registry with a compare function per sample | `src/benchmarking/samples/sampleRegistry.js` | Each port gets a sample + comparison (the two-span case first) |
| PCF ⇄ canonical geometry, engineering PCF | `src/core/geometry/adapters/pcfToCanonicalGeometry.js`, `src/core/pcfx/engineeringPcf.js` | Import path; B3 second model for LOADCALC |
| Integrated report | `src/core/reporting/createIntegratedEngineeringReport.js` | Where LOADCALC's schedule (A6) plugs in |

**Hand check of PR #5's frame solver** (same two spans, 12 kN): 2,250 / 7,500 / 2,250 N,
the same as LOADCALC's three-moment and the textbook. So inside Simplified the
frame solver already fixes the 20 % error; A1 becomes optional.
- The frame solver's supports are two-way (they can pull down), with no friction.
  The three-moment method releases a support that would pull down, which suits
  rest supports. So A1 stays useful as the "hand method" a trainee can follow,
  and as a lift-off check, not as the main load path.

## How to port (so the two copies don't drift)

- Copy LOADCALC modules into Simplified as a **read-only vendor folder** with a hash manifest
  and a check, the same way Simplified already vendors `pipe-component-data`
  (`npm run check:pcd`). Fixes go to LOADCALC first, then re-vendor.
  This also keeps Simplified's "files under 150 lines" rule for its own code.
- Unit adapter at the edge: LOADCALC is mm / N / °C, Simplified is in / lbf / °F.
- One shared hand case per port, as a test in **both** repos.
- Data into LOADCALC goes in as a **proposal the owner approves** (Calculation Defaults
  card CSV upload), never written silently. A before/after 1885S table comes first
  if any pinned number moves (LOADCALC rule).
- LOADCALC stays empirical: Simplified's frame solver may only give an outside
  reference file, never run inside Load Calc.

## Suggested order

(Revised after reading PR #5.)
1. **3D Calc uses PR #5's frame solver** for support loads (in-repo, no port), plus
   **A2** weights so the loads resolve. Two-span case added as a sample.
2. **B1** expansion CSV for LOADCALC, built with PR #5's interpolation, with the
   1885S before/after table, for your approval.
3. **PR #5 frame solver → LOADCALC reference file**: run 1885S through it and compare
   with LOADCALC in the Accuracy step (the 10 % target finally gets a reference).
4. **A3** guide range (settles the 3EI vs 12EI force question).
5. **A1** three-moment as the trainee's hand-method view, and **B3** second model.

## Open points for the owner

- Is `wtValveweights.json` fine to copy into Simplified (source: Topo Validator weight master)?
  Both repos are public.
- Source of Simplified's expansion and modulus tables, and SA825 values.
- For B3: confirm the chosen benchmark model is synthetic, not taken from a client job.
- Company name in Simplified's UI and documents in its public repo (raised earlier).
