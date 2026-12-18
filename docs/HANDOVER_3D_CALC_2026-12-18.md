# Handover: 3D Calc in Simplified, 2026-12-18

Follows [HANDOVER_3D_CALC_2026-12-17.md](HANDOVER_3D_CALC_2026-12-17.md). The plan is [PLAN_3D_ONE_TAB_2026-12-10.md](PLAN_3D_ONE_TAB_2026-12-10.md).

## 1. Where things stand

- **GitHub main is `229b20e`** (Simplified #81 merged on 2026-12-18; CI `certify` passed on its head `53f24be`).
- **The plan S0–S10 is merged, except S5** (one data source). Of S5, only the gasket G fix (#40) and the allowables card (#36) are in.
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
| `wt-s5` | `calc3d/s5a-e-alpha-vs-t` from `229b20e` | Yes: Task 1 below. |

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
1. **GLB-PCF-2.5-Editor PR #76 (E-53):** Phase 0 test fix at `tests/engineering-wt01-e53-uxml-exchange.test.mjs:14`. Not answered.
2. **Which E for S5a** (asked 2026-12-18, waiting). The choices:
   - **B31.3 basis (suggested):** Ea at installed temperature for stress range and flexibility, with hot reactions also shown × Em/Ea;
   - E at design temperature everywhere;
   - α only, E unchanged.

---

## 4. Next 3 steps

### Task 1 (suggested): S5a, E and α vs temperature from PCD
**Today E and α depend on how the model got in:**

| Route | E | α |
|---|---|---|
| Sketcher push, mocks, new models | fixed 27,000,000 psi | fixed 6.72e-6 /°F |
| UXML, PCF and old 3D Solver projects | Simplified's own table (`src/utils/materialUtils.js`) at design temperature | same table, at design temperature |
| "Each line's own temperature" | as above | table α per line (`model/lineTemperatures.js`) |

PCD's curves (`src/vendors/pcd/src/engine/props/materialCurves.js`, 47 materials) are unused.

- **Do:**
  - one helper, for example `src/3d-analysis/model/materialBasis.js`, that reads PCD's curves through `src/3d-analysis/pcd/pcdApi.js`;
  - replace the three copies of the lookup in `AnalysisStore.js` (around lines 299, 406, 682 and 1022);
  - feed E and α to every mode: `pcdLoadCases.js` (lines 58, 101), `nozzleFrameLoads.js` (line 45), and the per-leg `params`;
  - use the E basis the owner picks.
- **Watch:**
  - `frameSupportLoads.js` uses a fixed E of 203,000 MPa for weight only. With one material, E cancels out of weight-only reactions, so leave it.
  - Em/Ea needs Em at operating temperature for every material used in the mocks; check PCD has them.
- **Done means:**
  - before/after tables for Full analysis, Quick check and Second opinion on L-bend, 3D route and BM-01, made with `numbers.mjs`;
  - unit tests comparing E and α against PCD's curves;
  - a hand check: one carbon-steel case, stress range × Ea/27e6.

### Task 2: S5b, pipe sizes and weights from PCD
- **Do:**
  - a lazy catalog loader, `src/3d-analysis/db/catalog.js`;
  - pipe OD and wall from PCD `pipes.json` (489 rows), replacing Simplified's pipe-size tables;
  - `weightDefaults.js` onto PCD component rows, keeping LOADCALC's ESDV/XCV weights.
- **Watch:** numbers move, because of weights and walls. `spl2_database.js` holds mm values under an `od_in` key; retire it, don't copy it.
- **Done means:** before/after tables per mode for support loads, stress and nozzle, and a short list of any pipe size that changed.

### Task 3: S5c, cleanup with no number changes
- **Do:**
  - delete `src/3d-analysis/GC3DCalcEngine.js`: nothing imports it, since every importer uses `src/core/solvers/gc3d/` through its `index.js`;
  - make `src/3d-analysis/GC3DSIFEngine.js` and `GC3DUnitConverter.js` re-exports of the `core/solvers/gc3d/` copies, after diffing the two copies;
  - remove `wt-s0`.
- **Done means:** `check:full` passes with a zero numbers diff, and no file imports a deleted path.
