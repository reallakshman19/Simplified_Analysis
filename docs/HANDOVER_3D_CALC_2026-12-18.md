# Handover: 3D Calc in Simplified, 2026-12-18

Follows [HANDOVER_3D_CALC_2026-12-17.md](HANDOVER_3D_CALC_2026-12-17.md). The plan is [PLAN_3D_ONE_TAB_2026-12-10.md](PLAN_3D_ONE_TAB_2026-12-10.md).

## 1. Where things stand

- **GitHub main is `229b20e`** (Simplified #81 merged on 2026-12-18; CI `certify` passed on its head `53f24be`).
- **The plan S0–S10 is merged, except S5** (one data source), which was finished on 2026-12-19: see Tasks 1 to 3 below.
- **S0 was already done** on 2026-12-10 (#25). It was re-checked on 2026-12-18: `tests/frame-anchor-fixity.test.js` 4/4, `check:pcd` 8/8, and CI runs `check:pcd` plus about 50 3D Calc browser specs.

### What #81 did: one Solve mode
The top bar has one **Solve mode** instead of the "Beam-element FEA" button and the Stress and Support dropdowns.

| Mode | Stress | Support loads | Nozzle / flange |
|---|---|---|---|
| Full analysis (default) | B31.3 code stress (PCD load cases) | Load cases (PCD) | Load cases (PCD) |
| Quick check | Per leg (GC3D, 12EI) | Three-moment | Frame (PCD) |
| Second opinion | B31.3 code stress (PCD load cases) | Flexibility (PCD) | Flexibility (PCD) |
| Custom | any | any | any |

- **Files:**
  - `src/3d-analysis/methods/solveModes.js` holds the table, `solveModeOf` and `solveModePatch`;
  - `methods/SolveModeControl.jsx` is the picker;
  - `methods/useSolveModeView.js` drives the "set by <mode>" lines;
  - the store action is `setSolveMode`.
- **The mode is not stored:** it is read from the four methods, so a saved file opens on the mode it matches, or on Custom.
- **Things learned building it:**
  - **Force convention:** per-leg forces are worked out in every mode, so 12EI vs 3EI moves numbers even in Full analysis. Every mode fixes 12EI.
  - **GC3D vs Branch screening** is chosen by the topology router from the model. BM-01 has a tee, so it gets Branch screening. Modes don't set it.
  - **`loadMockModel` keeps the current methods;** it does not reset them. Tests must set the mode they need.
  - **Browser tests:** to choose a hidden dropdown, use `e2e/helpers/solveMode.js` (`chooseMethod`, `chooseSolveMode`). It opens Custom first.
- **Checks:** `tests/calc3d-solve-modes.test.js` shows each mode gives the same numbers as the old dropdown combination, on L-bend, 3D route and BM-01.

## 2. Environment

### Worktrees of `D:\Simplified_Analysis`
| Worktree | Branch / commit | Keep? |
|---|---|---|
| `D:\Simplified_Analysis` (main checkout) | `main` at `7a567cf` (one PR behind GitHub) | Yes. Its `node_modules` was reinstalled on 2026-12-18 (`npm ci`, 556 packages). Fast-forward it to see #81 in the `simplified-dev` preview. |
| `wt-wt01` | detached at `41e58bb` | Yes, while the WT-01 walkthrough is open. It has its own `node_modules`. |
| `wt-s0` | `ui3d/solve-modes`, merged as #81 | Remove: unlink the `node_modules` junction first. |
| `wt-s5` | `calc3d/s5b-pipe-sizes-weights-pcd` from `97f1800` | Yes: Task 2 below. |

The old worktrees `wt-modal`, `wt-stress`, `wt-uxml`, `wt-spec`, `wt-ui` and `wt-preview` were removed on 2026-12-17, along with their local branches; all of their work is on `main`.

### Preview entries (LOADCALC's local `.claude/launch.json`, never committed)
| Entry | What it serves |
|---|---|
| `simplified-dev` | port 5182, the main checkout |
| `simplified-modes` | port 5186, `wt-s0`; point it at `wt-s5` for Task 1 |
| `simplified-wt01` | port 5185 |

### Commands (changes since 2026-12-17)
- **E2E:** use `PLAYWRIGHT_BROWSER_CHANNEL=chrome` (the installed Chrome).
  - Playwright 1.59.1 wants headless-shell build 1217, which is not installed, so `chromium-headless-shell` fails to launch.
  - Keep `--workers=1 --timeout 180000` and a free `PLAYWRIGHT_PORT`.
- **Busy machine:** expect a few timeouts on a long run (a dev-server module fetch, Sketcher tab waits). Rerun the failed tests alone before calling them real.
- **Numbers check:** `node D:\CodeE\_cache\tmp\reland51\numbers\numbers.mjs <repoRoot> <out.json>` runs every sample × method through the store in Node. Run it on `main` and on a branch, then diff the two.

The owner rules are unchanged; see the 2026-12-17 handover §2.

## 3. Open items (already asked; do not ask again unprompted)
1. ~~GLB-PCF-2.5-Editor PR #76 (E-53) Phase 0 test fix~~: fixed by GLB-PCF-2.5-Editor PR #79, merged 2026-12-19.
2. ~~Which E for S5a~~: the owner chose the **B31.3 basis** on 2026-12-19. Built as below.

---

## 4. Next steps

### Task 1: S5a, E and α vs temperature from PCD (done, 2026-12-19)
- **Where:** `src/3d-analysis/model/materialBasis.js` reads PCD's curves through `src/core/pcd/pcdApi.js`. Every import route, the Params card, the per-line temperatures and the load-case, nozzle and flange runs use it.
- **Ea** is E at **70 °F (21 °C)**, the reference temperature B31.3 319.3.2 names. It equals "E at the installed temperature" only when that is 70 °F. Every method solves with Ea.
- **α** is the mean from installation to operating temperature, interpolated in the table (the old lookup took the nearest row).
- **Em/Ea** gives hot reactions, weight part + heat part × Em/Ea (319.5.1, no cold spring). They are shown beside the OPE loads and nozzle loads; the checks still use the Ea loads.
- **`params.materialBasis`** says whether E and α come from the curves, were typed, or came with an older file. Typed and file values never move with temperature; "Use the curves" in Params goes back.
- **Not covered:** one E and α still serve the whole model (the first pipe's material). Mixed materials, and materials PCD lacks (for example A335 P11, API 5L), now give an error-check warning.
- **Numbers (carbon steel, 70 to 450 °F):** E 27.0 → 29.5 Msi, α 6.72e-6 → 6.93e-6 /°F, so heat stress and heat loads rise 12.7%. Weight loads and sustained stress do not change.

| Sample | Per-leg Sb, psi | Code S_E (EXP), MPa | S_L (SUS), MPa |
|---|---|---|---|
| L-bend | 19,510 → 21,983 | 100.1 → 112.8 | 31.2 → 31.2 |
| 3D route | 10,485 → 11,813 | 39.6 → 44.6 | 70.3 → 70.3 |
| BM-01 | 69,613 → 78,433 | 230.8 → 260.0 | 67.0 → 67.0 |

Largest anchor force (N): OPE before → after, and the new hot value.

| Sample | Full analysis | Quick check | Second opinion |
|---|---|---|---|
| L-bend | 6,920 → 7,705 (hot 7,231) | 8,732 → 9,767 (hot 9,142) | 6,919 → 7,704 (hot 7,230) |
| 3D route | 3,789 → 3,807 (hot 3,796) | 3,957 → 3,994 (hot 3,971) | 3,789 → 3,807 (hot 3,796) |
| BM-01 | 13,663 → 15,385 (hot 14,346) | 18,105 → 20,399 (hot 19,016) | 13,661 → 15,383 (hot 14,345) |

### Task 2: S5b, pipe sizes and weights from PCD (done, 2026-12-19)
- **Where:** `src/core/pcd/pipeCatalog.js` is the one pipe-size table: PCD `pipes.json`, 381 usable rows, NPS 1/4 to 48, 18 schedules. The Sketcher, 3D Calc, Pipe Solver and Pipe Rack all read it.
- **Generated rows, not a lazy loader:** `scripts/build-pcd-catalog.mjs` writes compact rows (13 kB for pipes, 6 kB for flanges), so the lookups stay synchronous. `tests/pipe-catalog.test.js` fails when they no longer match their PCD source.
- **Exact inch sizes:** PCD lists B36.10M's rounded metric column (NPS 6 is 168.3 mm for 6.625 in). Calculations use the exact inch sizes, so sizes that were right before give the same numbers.
- **Retired:** `pipe_properties.json`, the rows in `pipeProperties.js`, `ASME_B36_10`, and the pipe table in `spl2_database.js` (its material tables stay).

**Pipe sizes that changed**

| Size | Before | Now |
|---|---|---|
| NPS 10 Sch 80 | 12.70 mm (the XS wall) | 15.09 mm (0.594 in): inertia and bending stiffness +15.7% |
| 357 other size and schedule pairs | missing from the main lookup | found |

**Weights**
- Weld-neck and blind flanges come from PCD, which lists the **bare flange**. LOADCALC's are a median 19% (weld neck) and 14% (blind) heavier from DN 80 up, because they hold about half a bolt set (median share 0.50 for weld necks, 0.44 for blinds, from PCD's bolt weights).
- **Add bolt weights** (Params > Weight defaults, off by default) adds PCD's bolt and nut sets to those flanges. A joint gets one set: mating flanges carry half each, a flange on a valve or equipment the full set. Weights the user entered and LOADCALC weights are not changed. The 132 sets (NPS 1/2 to 24, class 150 to 2500) come from PCD's source tables through `scripts/extract-pcd-bolt-weights.mjs`, because PCD's own flange dataset leaves them out.
- **Valve weights come from PCD** (owner, 2026-12-19) through `scripts/extract-pcd-valve-weights.mjs`. PCD's own ball table has one weight per size and three class 2500 values below the weight of two flanges, so the ball weights by bore are LOADCALC's, added to PCD as full bore, reduced bore and short pattern (PipeComponentData PR #60). The same PR adds LOADCALC's ESDV, XCV, triple-offset butterfly and larger globe valves. LOADCALC's NPS column has 1 1/4 and 1 1/2 swapped; PCD has them corrected.
- LOADCALC keeps the NPS 22 swing check in class 900 and 1500, series A and B flanges, spectacle blinds, and blinds above NPS 24. Its NPS 22 class 150 globe valve (228 kg flanged, 1,600 kg with butt-weld ends) is refused in both places; the user enters that weight.
- Elbows, tees and caps stay counted as pipe of the same length. PCD has their weights, but adding them would count the metal twice.

**Numbers:** 192 sample × method cases. Only BM-01 moves, because only it has flanges on default weights. Stress, code stress, heat loads and every status are unchanged.

| BM-01, largest support load, N | Before | Now |
|---|---|---|
| Full analysis | 9,284 | 9,235 (−0.5%) |
| Quick check | 10,797 | 10,743 (−0.5%) |
| Second opinion | 9,284 | 9,235 (−0.5%) |

Pipe Rack loop-order scores move by up to 0.041%, because the inertia is now worked out, not hand-rounded. The BM-03 and PR-LOOP references were recalculated from the closed form; tolerances are unchanged.

### Task 3: S5c, cleanup with no number changes (done, 2026-12-19)
- `src/3d-analysis/GC3DCalcEngine.js` is deleted. Nothing imported it, and it lacked the corrosion and mill allowances of the copy in `src/core/solvers/gc3d/`.
- `src/3d-analysis/GC3DSIFEngine.js` and `GC3DUnitConverter.js` were identical to the copies in `src/core/solvers/gc3d/` and are now re-exports of them. `tests/calc3d-code-stress.test.js` fails if a second copy comes back.
- No result changes.

### Guides without a rest (owner, 2026-12-19)
- A guide imported from UXML or ACCDB without a rest now holds the pipe sideways only, as in CAESAR II. Before, it also carried weight, so nearby rests showed too little load.
- It keeps the weight, and the import names it, when something else at that point may carry it: a separate rest, a hanger, a rod or spring kept by name, or a hold at an angle.
- A guide picked in 3D Calc or the Sketcher is unchanged: it holds the vertical until Rest is unticked. PCF guides are unchanged: a PCF does not say whether there is a rest.
- **Equal share** (owner, 2026-12-20) shares weight only among supports that hold the vertical, as the other methods do. Before, side guides and line stops took a full share: about half of BM-01's weight. It is still a rough estimate, without span continuity.
