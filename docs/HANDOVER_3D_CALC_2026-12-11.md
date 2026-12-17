# Handover: 3D Calc in Simplified, 2026-12-11

> **Superseded by `HANDOVER_3D_CALC_2026-12-17.md`.** #49, #51 (via #76) and #53 are now on main, and the three tasks below were delivered by #51.

For the owner and the next agent. Read with `docs/SPEC_3D_CALC_PROTOTYPE_2026-12-11.md`, which is the work plan, and `docs/PLAN_3D_ONE_TAB_2026-12-10.md`, the solver plan this work followed.

---

## 1. Where things stand

| Item | State |
|---|---|
| #46 UXML import | Merged, 41aefed |
| #47 Modes (PCD modal) | Merged, 98b48b3 |
| #48 UI clean-up (methods in the toolbar, support symbols, geometry table, Edit in Sketcher) | Merged, 301dc27. This is `main` today. |
| **#49 B31.3 code stress (Load cases, PCD) as a Stress method** | **Open.** certify SUCCESS on head 3bfb959; mergeable. Waits for the owner's yes. |
| Spec + this handover | Local branch `docs/3d-calc-prototype-spec` (worktree `wt-spec`). Not pushed. |
| LOADCALC | Not touched in this work. Its checkout is on `b3-bm01-second-model` (PR #17, merged). The only local change is `.claude/launch.json`, which must never be committed. |

### What #49 does
- Adds "B31.3 code stress (Load cases, PCD)" to the **Stress** list, under a new **Solver** group. The three empirical methods stay, under **Empirical**.
- When it is picked, the PCD load-case solve runs whatever the support-load method is. If Support loads is also Load cases (PCD), the two share one solve.
- The Stress card shows the SUS / EXP / OCC table. The heatmap colours each pipe by its worst ratio; an elbow counts for both legs. The report gets a code-stress section.
- **No existing number moves.** Hand check through the store: a 3 m cantilever, 168.3 × 7.11 mm at 2 MPa, gives S_L = 19.3158 MPa (hand) = 19.3158 MPa (3D Calc), and the ratio to Sh is 0.1444.
- **Checks:**
  - check:full: 0 failures;
  - build: OK, start chunk 2,236.63 kB (+2.8 kB);
  - e2e: 56 of 58 on the CI list locally. The other 2 are in `v16-pcfx-import-export.spec.js`, which only works on port 5173;
  - certify: SUCCESS.
- **To merge (only on the owner's yes):**
  `gh pr merge 49 --repo reallakshman19/Simplified_Analysis --merge --match-head-commit 3bfb95906340daaf8680e80791907a1cef504fa2`

### What the spec holds (`docs/SPEC_3D_CALC_PROTOTYPE_2026-12-11.md`)
- **§0:** a prompt to paste into a low-effort agent, one work package per session.
- **§3:** 14 defects, each with its file and line. Six were seen live, among them:
  - Box zoom ("Marquee") crashes the 3D Calc tab ("R3F: Div is not part of the THREE namespace");
  - a 150 px pan moves the model only 5–8 px (the orbit centre is pulled back every frame);
  - Ortho "Auto Center" does not fit;
  - the L-bend legs are drawn in the elbow colour.
- **§5:** 11 work packages that make it a working prototype with no number moving (WP1–WP8c). Each has files, steps, hand-checked test values and e2e checks.
- **§6:** the professional features, ranked High or Medium ROI.

---

## 2. Environment

### Repos
| What | Where | Rule |
|---|---|---|
| Simplified (work repo) | `D:\Simplified_Analysis`, reallakshman19/Simplified_Analysis | PR per change; merge on the owner's yes after certify |
| LOADCALC | `D:\CodeE\LOADCALC` | Untouched. Never commit `.claude/launch.json` |
| PCD upstream clone | `D:\CodeE\_cache\pcd-u1` | Fixes go upstream first. `D:\Code-G\pipedata` must not be touched |
| GLB-PCF editor (the owner's) | `D:\CodeE\_cache\glb-pcf` | Read-only. Good references: `geometry/tangent-bend-curve.js`, `geometry/symbols.js` |
| LAFEA | — | Read-only |

### Worktrees of `D:\Simplified_Analysis`
| Worktree | Branch / commit | Keep? |
|---|---|---|
| `D:/CodeE/_cache/tmp/wt-stress` | `calc3d/stress-code-pcd` (#49), 3bfb959 | Keep until #49 merges |
| `D:/CodeE/_cache/tmp/wt-preview` | detached at 3bfb959 | Keep: the owner's 5183 preview serves it |
| `D:/CodeE/_cache/tmp/wt-spec` | `docs/3d-calc-prototype-spec`, local only | Keep until it is pushed |
| `wt-uxml`, `wt-modal`, `wt-ui` | #46, #47, #48 (all merged) | Can be removed with `git worktree remove <path>` once the owner agrees |

### Previews
These configs are in LOADCALC's local `.claude/launch.json`:
- **"simplified-new"** on port 5183 serves `wt-preview`. Open http://localhost:5183/Simplified_Analysis/.
  - To show a branch there: `git -C D:/CodeE/_cache/tmp/wt-preview checkout --detach <branch>`, then reload.
- **"simplified-ui"** on port 5184 serves `wt-ui` (old; it can go with that worktree).
- **Caution:** when the Claude window is not in view, the browser pane pauses animation frames. Camera behaviour can't be checked live then; use the e2e tests instead.

### Commands (details in spec §2)
- **Env:** `export npm_config_cache=D:/CodeE/_cache/npm TMP=D:/CodeE/_cache/tmp TEMP=D:/CodeE/_cache/tmp`.
- **Line endings:** working-copy files are CRLF. After writing a file (or after `sed -i`), convert it with the node one-liner in spec §2.3.
- **Full check:** `npm run check:full`, then `git checkout -- reports/ benchmarks/pilot-samples/pilot-sample-results.json benchmarks/pilot-samples/pilot-sample-results.md`.
- **E2E:**
  - use a per-worktree Playwright config (template in spec §2.4);
  - `PLAYWRIGHT_BROWSER_CHANNEL=chromium-headless-shell` is required (only the headless shell is installed), and add `--timeout 180000`;
  - the CI spec list is on the `check:e2e -- …` line of `.github/workflows/release-candidate.yml`.

### Owner rules (short)
- **Style:** plain short words. Commit small.
- **Remote work:** push, PR and merge only on the owner's yes. Merge after certify passes, with `--match-head-commit`. No force-push. Don't poll CI. Name the repo with every PR number.
- **Content:** never drop a calculation method. Any PR that moves numbers carries a before/after table. Vendored code is read-only. No client documents, secrets or personal details in commits.
- **Paths:** cache, temp files and logs go under `D:\CodeE\_cache\`.

---

## 3. Open items (already asked; do not ask again unprompted)

1. **Merge #49:** asked twice. Merge only when the owner says yes.
2. **Push the spec branch as a docs PR:** asked once. Push only on a yes.
3. **"The canvas ignores Up = Z":** asked earlier and passed over. It is now part of WP1 in the spec, so no question is needed.
4. **Known test caveat:** `e2e/v16-pcfx-import-export.spec.js` hard-codes port 5173, so it fails on other local ports. CI uses 5173.

---

## 4. Three suggested next tasks

All three are Part A of the spec: UI only, no number moves. Start each one from `origin/main` with the spec's §0 prompt and the given WP id. If #49 is not merged yet, that does not block these three.

### Task 1 (suggested): WP1, a camera that obeys the user
- **What:**
  - replace `CameraController` with `CameraRig`, which moves the camera only on a command or the mouse;
  - a real fit in ortho and perspective;
  - Up = Z for camera, views and grid;
  - right-drag and middle-drag pan, wheel zooms at the cursor;
  - a view cube;
  - the `__SIMPLIFIED_ANALYSIS_VIEW__` test hook.
- **Why first:** it fixes 5 of the 14 defects: D1 pan springs back, D2 selecting turns the camera, D3 ortho fit, D5 Up ignored, D6 grid. Every later work package needs its `requestCamera` and its test hook.
- **Size:** M, one PR (`ui3d/wp1-camera`).
- **Done when:**
  - e2e A1–A7 pass: fit fills at least 40% with every node inside, a pan and an orbit stay put, selecting keeps the camera, the Z-up and Y-up views are right;
  - unit tests U1–U6 pass (fit values hand-checked: ortho zoom 0.141667, perspective distance 3,377.6 mm);
  - no solver, vendor or benchmark file changes.
- **Risk:** the drei view cube may reset `camera.up`. The spec's fallback is to keep the axis gizmo and say so in the PR.

### Task 2: WP2, box zoom, box select, double-click, keys
- **What:**
  - rebuild "Marquee" as Box zoom: its rectangle is drawn outside the 3D canvas, and its handlers use refs;
  - add Box select, double-click to zoom, and the keys F, Shift+F, 1, 3, 7, 0, 5 and Esc.
- **Why:** it removes the only crash seen live (dragging with Marquee takes down the tab), and it is small.
- **Size:** S. Needs WP1.
- **Done when:** e2e B1–B4 pass with no page error: box zoom centres the picked node, box select picks both L-bend pipes, the keys work, and a double-click centres a node.

### Task 3: WP3, elbows drawn as arcs
- **What:**
  - a pure `planElbows` that draws long-radius arcs (R = 1.5 × NPS) by the Load-cases solver's own rules (`solvers/pcdArcs.js`);
  - PCF elbows go on their real tangent points; a corner with a support stays sharp, with the reason shown in the inspector;
  - straight legs are trimmed by T = R·tan(θ/2) and drawn in the pipe colour; the arc carries the elbow colour.
- **Why:** this is the owner's geometry complaint (corners are two cylinders meeting at a point). The picture then matches what the Load cases solver uses.
- **Size:** M. Needs WP1. It can run alongside WP2, but both touch `AnalysisCanvas.jsx` and `SegmentMesh.jsx`: merge one first, then merge `main` into the other (no force-push).
- **Done when:**
  - unit tests U1–U6 pass (L-bend: R = T = 228.6 mm, every arc point exactly R from the centre; 45°: T = 0.414214·R);
  - e2e: `elbows()` reports corner B of the L-bend as a 90° arc, and every BM-01 elbow is an arc or has a reason.

### After these three
WP4 (support symbols sized by OD) → WP5 (left Model Browser) → WP6 (hover tips) → WP7a/b (legend, per-case results, table links) → WP8a–c (undo, support tool, model check). Then the High-ROI items in spec §6: H1 the results table drawer and H2 the support load schedule are the best value.
