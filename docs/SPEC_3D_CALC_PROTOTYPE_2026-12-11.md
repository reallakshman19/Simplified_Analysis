# SPEC: 3D Calc, from demo to working prototype, then professional features

Date: 2026-12-11. Repo: reallakshman19/Simplified_Analysis. Area: `src/3d-analysis/`.
Written for a coding agent working at low effort. Follow it literally. If something here does not match the code you find, stop and ask (§9).

Contents: §0 prompt · §1 rules · §2 setup and checks · §3 what is broken · §4 target · §5 Part A work packages (make it work) · §6 Part B professional features by ROI · §7 test hook · §8 report and PR text · §9 stop and ask · §10 choices already made

---

## 0. Prompt to paste into the agent

```text
You work in reallakshman19/Simplified_Analysis (local clone D:\Simplified_Analysis).
Read docs/SPEC_3D_CALC_PROTOTYPE_2026-12-11.md: §1 rules, §2 setup, §3 what is broken,
§7 test hook, §8 report, §9 stop and ask. Then do ONE work package: <WP-ID>.
Do its steps in order. Do nothing that is not in that work package.
Use plain short words in UI text, commit messages and PR text.
You are done only when every "Done when" line is true and every check in §2.4 passes.
Then report as §8 says and ask one question: "Push and open the PR?"
If anything in §9 happens, stop and ask the owner. Do not guess.
```

Order of work packages: WP1 → WP2 → WP3 → WP4 → WP5 → WP6 → WP7a → WP7b → WP8a → WP8b → WP8c. Part B items (§6) come after Part A, when the owner picks them.

---

## 1. Rules (the owner's rules; do not break them)

1. One work package = one branch `ui3d/<wp-id>-<short-name>` = one PR. Commit small: one step per commit. End each commit message with the Co-Authored-By trailer your tool adds.
2. Push, open the PR and merge **only after the owner says yes in chat**. Merge only after CI `certify` passes on the head commit, with `gh pr merge <N> --repo reallakshman19/Simplified_Analysis --merge --match-head-commit <full sha>`. No force-push. Do not poll CI.
3. **Part A must not move any number.** Do not edit `src/3d-analysis/solvers/**`, `src/core/solvers/**`, `src/vendors/**`, `benchmarks/**` or `reports/**`. Importing from them is fine. One exception is named in WP7a.
4. Never drop a calculation method, a control or a `data-testid`. Before you rename or move a control, run `grep -rn "<test id or button text>" e2e tests` and keep what the tests use working.
5. New files: 150 lines or less. Do not refactor code your work package does not need.
6. No client documents, secrets or personal details in commits. Do not touch `D:\CodeE\LOADCALC` or any vendored folder.
7. Cache, temp files, logs and Playwright output go under `D:\CodeE\_cache\`.
8. Working-copy files use CRLF line endings (§2.3).
9. Use the classes already in use (`ws-btn`, `ws-card`, `ws-input`, the slate and sky colours). No new UI library. Words on screen: short and plain. Never write "qualified", "certified" or "approved" on a result.

---

## 2. Setup and checks

### 2.1 Worktree (PowerShell)

```powershell
git -C D:\Simplified_Analysis fetch origin
git -C D:\Simplified_Analysis worktree add D:\CodeE\_cache\tmp\wt-<wp> -b ui3d/<wp>-<short-name> origin/main
New-Item -ItemType Junction -Path D:\CodeE\_cache\tmp\wt-<wp>\node_modules -Target D:\Simplified_Analysis\node_modules
```

### 2.2 Every Git Bash shell

```bash
export npm_config_cache=D:/CodeE/_cache/npm TMP=D:/CodeE/_cache/tmp TEMP=D:/CodeE/_cache/tmp
cd D:/CodeE/_cache/tmp/wt-<wp>
```

### 2.3 Line endings

After you write a file, or after `sed -i` (which strips CR), run:

```bash
node -e "const fs=require('fs'),f=process.argv[1];fs.writeFileSync(f,fs.readFileSync(f,'utf8').replace(/\r?\n/g,'\r\n'))" <file>
```

### 2.4 Checks (all must pass before you report)

| # | Command | Must be |
|---|---|---|
| C1 | `npm run lint` | 0 errors |
| C2 | `node --test tests/<your new test files>` | all pass. Also add each new test file to the `check:workflows` script in `package.json` |
| C3 | `npm run check:full > D:/CodeE/_cache/tmp/<wp>-full.log 2>&1; echo $?` | prints 0 |
| C4 | `git diff --stat origin/main -- src/3d-analysis/solvers src/core/solvers src/vendors benchmarks` | prints nothing (Part A: no number can move). Then run `git checkout -- reports/ benchmarks/pilot-samples/pilot-sample-results.json benchmarks/pilot-samples/pilot-sample-results.md` (check:full rewrites them every run) |
| C5 | `npx vite build` | OK. Note the size of the largest `dist/assets/index-*.js` for the PR |
| C6 | E2E: your new spec plus the CI list (below) | all pass. Known: `e2e/v16-pcfx-import-export.spec.js` only works on port 5173; note it, do not fix it |

E2E config: save as `D:/CodeE/_cache/tmp/pw-<wp>.config.mjs` and pick a free port from 5190 to 5199.

```js
import { defineConfig, devices } from 'D:/Simplified_Analysis/node_modules/@playwright/test/index.mjs';
const WT = 'D:/CodeE/_cache/tmp/wt-<wp>', PORT = 5190;
export default defineConfig({
  testDir: `${WT}/e2e`, outputDir: 'D:/CodeE/_cache/tmp/pw-out-<wp>',
  fullyParallel: false, retries: 0, workers: 1, reporter: 'line',
  use: { baseURL: `http://localhost:${PORT}`, trace: 'off', screenshot: 'only-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], channel: process.env.PLAYWRIGHT_BROWSER_CHANNEL || 'chromium' } }],
  webServer: { command: `npm run dev -- --host --port ${PORT} --strictPort`, cwd: WT, url: `http://localhost:${PORT}`, reuseExistingServer: true, timeout: 120000 },
});
```

Run (only the headless shell is installed, so the channel variable is required):

```bash
specs=$(grep -o 'check:e2e -- [^"]*' .github/workflows/release-candidate.yml | head -1 | sed 's/check:e2e -- //; s#e2e/##g; s/--project=chromium//; s/--workers=1//; s/--retries=0//')
PLAYWRIGHT_BROWSER_CHANNEL=chromium-headless-shell npx playwright test --config D:/CodeE/_cache/tmp/pw-<wp>.config.mjs --timeout 180000 <your-new-spec>.spec.js $specs
```

Add each new e2e spec file to the `check:e2e -- ...` line in `.github/workflows/release-candidate.yml`.

### 2.5 Show the owner

The owner's preview "simplified-new" (port 5183) serves `D:/CodeE/_cache/tmp/wt-preview`. To show your branch there, run `git -C D:/CodeE/_cache/tmp/wt-preview checkout --detach ui3d/<wp>-<short-name>`, then reload http://localhost:5183/Simplified_Analysis/. Never commit or push from wt-preview.

### 2.6 E2E page set-up and mock facts

- Copy the start of `e2e/3d-simplified-ui-panel.spec.js`. It sets `window.__SIMPLIFIED_ANALYSIS_E2E__ = true` before load and opens the tab `nav-tab-3d-analysis`.
- Mock buttons: `3d-simplified-mock-l-bend`, `-z-shape`, `-u-loop`, `-3d-route`, `-bm01`.
- Mocks are 6 in Sch 40 pipe (OD 168.3 mm, wall 7.11 mm). Positions are in inches in `src/3d-analysis/mockModels.js` (×25.4 for mm).
  - **L-bend:** A (0,0,0) anchor → B (240,0,0) elbow → C (240,120,0) anchor.
  - **3D route:** A (0,0,0) anchor → B (300,0,0) elbow → C (300,180,0) elbow → D (300,180,120) anchor. C→D is the vertical leg when Up = Z.
- BM-01 has 20 nodes and 19 pipes, the same counts as the Model & Screening card.
- To find the canvas, use `page.locator('[data-testid="3d-simplified-analysis-tab"] canvas').first()`.

---

## 3. What is broken today (checked 2026-12-11 on main 301dc27 plus PR #49)

| ID | Problem | Where | How we know |
|---|---|---|---|
| D1 | **Pan springs back.** Every frame pulls the orbit centre back to the old centre, so a pan becomes a small turn. | `AnalysisCanvas.jsx:106-119` (`target.lerp` every frame) | Live: a 150 px right-drag moved the labels only 5–8 px |
| D2 | **Selecting turns the camera.** Picking a node or pipe re-aims the view at it. | `AnalysisCanvas.jsx:27-104` (the effect re-centres on the selection), then D1 | Code |
| D3 | **Ortho does not fit.** In Ortho, "Auto Center" leaves the model clipped. The zoom is fixed; the fit only moves the position. | `AnalysisCanvas.jsx:298` (`zoom={0.1}`) | Live, BM-01 |
| D4 | **Box zoom crashes the tab.** Dragging with "Marquee" on shows "Application panel error: R3F: Div is not part of the THREE namespace". Even without the crash it would never zoom, because the handlers keep a stale `startPoint`. | `MarqueeZoom.jsx:131-146` (DOM inside `<Canvas>`), `:121` (dependency list) | Live |
| D5 | **The canvas ignores Up.** Camera up is always +Y, and Top and Front assume Y-up. Models default to Up = Z, so they lie on their side and "Top" shows a side view. | `AnalysisCanvas.jsx:66-90`, `AnalysisStore.js:89` | Code and live |
| D6 | **Grid in the wrong place:** fixed at y = −500 mm in the XZ plane. | `AnalysisCanvas.jsx:307-308` | Code |
| D7 | **No elbow arcs.** A corner is two straight cylinders meeting at a point. Pipes that touch an `elbow` node get compType ELBOW (for SIFs), so whole runs show in the elbow colour. | `SegmentMesh.jsx`, `AnalysisStore.js:775-783` | Code; live (L-bend legs drawn green) |
| D8 | **Support symbols** are fixed 900 mm arrows × (model span / 18), not sized to the pipe. The double arrows run through the pipe centre. Rest and spring look the same. No tag, and clicking a symbol does nothing. | `SupportGlyph.jsx:17, 57` | Code |
| D9 | **Node spheres** are a fixed 200 or 250 mm radius: bigger than a 2 in pipe, lost inside a 24 in pipe. Every node has a DOM label, which gets slow past about 300 nodes. | `NodeMesh.jsx:15, 61` | Code |
| D10 | **No left pane.** There is no model tree and no list of supports, load cases or results. | `AnalysisTab.jsx:419-497` (canvas + right dock only) | Live |
| D11 | **Results in the canvas:** no legend; colour only by "Component Type" or "Stress Heatmap"; the deflected shape shows only the frame weight case, though every load case carries `nodeDisplacements`. | `AnalysisTab.jsx:240-241`, `DeflectedShape.jsx:10-20`, `solvers/pcdLoadCases.js:121` | Code |
| D12 | **No undo or redo.** No view keys either: Esc only closes Params. | `AnalysisTab.jsx:148-155` | Code |
| D13 | **"Add Anchor" only places anchors.** Its click on empty space does nothing, and there is no way to place a rest, guide or spring in the canvas. | `AnalysisCanvas.jsx:124-140`, `NodeMesh.jsx` handleClick | Code |
| D14 | **Selection and hover.** A selected pipe turns orange, which hides its result colour. Hover only turns the pipe white; there is no tooltip. | `SegmentMesh.jsx:65` | Code |

---

## 4. Target: what "working prototype" means

### 4.1 Layout

```
┌ App tabs: Home/Viewer · PCF · Sketcher · 3D Calc · … ────────────────────────────────────┐
│ Existing toolbar rows (keep every control and test id)                                    │
├───────────────┬──────────────────────────────────────────────────┬───────────────────────┤
│ MODEL BROWSER │ HUD: Fit · Selection · Box zoom · Box select ·    │ RIGHT DOCK (as today) │
│ (WP5, new)    │      Top Front Right Iso · Ortho · Deflected ·    │ Summary · Supports ·  │
│ search        │      Labels · Symbols · Undo/Redo                 │ Properties · Stress · │
│ ▸ Nodes 20    │                                                  │ Export · Console      │
│ ▸ Pipes 19    │                  3D canvas                       │                       │
│ ▸ Elbows 4    │                                                  │                       │
│ ▸ Supports 7  │ [Legend] (WP7a)                     [View cube]  │                       │
│ ▸ Load cases  │                                                  │                       │
│ ▸ Results     │                                                  │                       │
├───────────────┴──────────────────────────────────────────────────┴───────────────────────┤
│ Status bar (Part B, H4): selection · units · Up · methods · run state                     │
└───────────────────────────────────────────────────────────────────────────────────────────┘
```

### 4.2 Mouse and keys (the usual CAD and pipe-stress habits)

| Input | Action |
|---|---|
| Left-drag | Orbit around the orbit centre |
| Right-drag, middle-drag or Shift + left-drag | Pan |
| Wheel | Zoom at the cursor |
| Left-click a pipe, node, elbow or support | Select it (Shift or Ctrl adds or removes pipes) |
| Left-click empty space (mouse moved 4 px or less) | Clear the selection |
| Double-click an item | Zoom to it |
| Right-click without moving (4 px or less) | Context menu (WP8b) |
| F / Shift + F | Fit all / zoom to the selection |
| 1 / 3 / 7 / 0 | Front / Right / Top / Iso |
| 5 | Ortho ↔ Perspective |
| Esc | Clear the selection, leave the current tool, close menus |
| Ctrl + Z / Ctrl + Y (or Ctrl + Shift + Z) | Undo / Redo (WP8a) |

Keys work only while the 3D Calc tab is shown and the focus is not in an input, select, textarea or editable field.

### 4.3 One principle

**The camera moves only when the user asks:** by mouse, by the view cube, or with Fit, Selection, the view buttons, double-click, or the first load of a model. Selecting, editing and running never move the camera.

---

## 5. Part A: work packages (make it work; no number moves)

### WP1: Camera that obeys the user

Fixes D1, D2, D3, D5, D6. Size M. Branch `ui3d/wp1-camera`.

**Files**
- NEW `src/3d-analysis/view/cameraMath.js` (pure, no React):
  - `upVector(verticalAxis)`;
  - `viewDirection(view, verticalAxis)`;
  - `fitCamera({ points, pad, direction, up, width, height, fovDeg, ortho })`;
  - `gridPlacement({ points, verticalAxis, maxOd })`.
- NEW `src/3d-analysis/view/CameraRig.jsx`. It replaces `CameraController` (`AnalysisCanvas.jsx:14-122`).
- NEW `src/3d-analysis/view/ViewProbe.jsx`: the test hook (§7).
- CHANGE `src/3d-analysis/AnalysisStore.js`: the camera command (below).
- CHANGE `src/3d-analysis/AnalysisCanvas.jsx`: use the new parts; give test ids to the HUD buttons; add a Right view button; new grid; view cube.
- NEW `tests/calc3d-camera-math.test.js` and NEW `e2e/3d-simplified-camera.spec.js`.

**View directions.** Each is the unit vector from the target to the camera. Screen-up is the Up axis.

| View | Up = Z | Up = Y |
|---|---|---|
| Top | normalise(0, −0.001, 1) | normalise(0, 1, 0.001) |
| Front | (0, −1, 0) | (0, 0, 1) |
| Right | (1, 0, 0) | (1, 0, 0) |
| Iso | normalise(1, −1, 1) | normalise(1, 1, 1) |

The 0.001 keeps the camera off the pole, so the screen's up stays steady (with Up = Z, Top shows +X to the right and +Y up).

**fitCamera** (copy this; points in mm). It fits the model's outline as seen from that view, not a bounding sphere, so a flat model fills the screen: hand-checked, the L-bend in iso fills 57% of the width in perspective and 75% in ortho.

```js
const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const n = Math.hypot(...a); return a.map((v) => v / n); };
const MIN_HALF = 250; // mm: a single point still gives a sensible view

export function fitCamera({ points, pad = 0, direction, up, width, height, fovDeg = 50, ortho = false }) {
  const min = [0, 1, 2].map((i) => Math.min(...points.map((p) => p[i])));
  const max = [0, 1, 2].map((i) => Math.max(...points.map((p) => p[i])));
  const mid = min.map((v, i) => (v + max[i]) / 2);
  const R = Math.max(Math.hypot(...sub(max, min)) / 2 + pad, 500); // for near, far and the zoom limits
  // Screen axes of this view: d points from the target to the camera, f is where the camera looks.
  const d = unit(direction), f = d.map((v) => -v);
  let r = cross(f, up);
  if (Math.hypot(...r) < 1e-9) r = cross(f, [1, 0, 0]);
  r = unit(r);
  const u = cross(r, f);
  const xs = points.map((p) => dot(sub(p, mid), r)), ys = points.map((p) => dot(sub(p, mid), u));
  const zs = points.map((p) => dot(sub(p, mid), d));
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const target = mid.map((v, i) => v + r[i] * cx + u[i] * cy);
  const halfW = Math.max((Math.max(...xs) - Math.min(...xs)) / 2 + pad, MIN_HALF);
  const halfH = Math.max((Math.max(...ys) - Math.min(...ys)) / 2 + pad, MIN_HALF);
  const at = (dist) => target.map((v, i) => v + d[i] * dist);
  if (ortho) {
    const zoom = 0.85 * Math.min(width / (2 * halfW), height / (2 * halfH)); // drei's ortho camera: 1 mm = zoom px
    return { target, position: at(4 * R), zoom, near: 0.1, far: 10 * R, maxDistance: Infinity, minZoom: zoom / 50, maxZoom: zoom * 500 };
  }
  const tv = Math.tan((fovDeg * Math.PI) / 360), th = tv * (width / height); // tan of half the vertical / horizontal view angle
  const dist = 1.05 * Math.max(halfW / th, halfH / tv) + Math.max(0, ...zs); // + the nearest point's depth
  return { target, position: at(dist), zoom: 1, near: Math.max(1, R / 500), far: dist + 200 * R, maxDistance: 50 * R, minZoom: 0, maxZoom: Infinity };
}
```

**gridPlacement:** a horizontal plane at (lowest node coordinate along Up) − maxOd, centred under the model.
- size = 2 × max(horizontal extent, 10,000 mm), rounded up to 1,000 mm;
- divisions = size / 1,000, at most 200;
- rotation `[Math.PI / 2, 0, 0]` for Up = Z (a GridHelper lies in XZ; this turns it into XY), `[0, 0, 0]` for Up = Y.

**Store (`AnalysisStore.js`)**
1. Add state `cameraCommand: null` and this action:
   `requestCamera: (kind, view = null, points = null) => set((s) => ({ cameraCommand: { kind, view, points, seq: (s.cameraCommand?.seq ?? 0) + 1 } }))`, where kind is `'fit'`, `'selected'` or `'points'`.
2. Keep `setCameraViewMode(mode)` for old callers, as a wrapper:
   - `'auto'` → `requestCamera('fit')`;
   - `'top'`, `'front'`, `'iso'` → `requestCamera('fit', mode)`;
   - `'selected'` → `requestCamera('selected')`.
   Remove the `cameraViewMode` state only if `grep -rn cameraViewMode src e2e tests` shows no other reader.
3. Call `get().requestCamera('fit', 'iso')` at the end of every action that loads a whole model: `importFromCanonicalGeometry`, `importFromUxmlResult`, `importFromSketcher`, and the project Open path (find it with `grep -rn "importFrom\|setNodes(" src/3d-analysis/project src/3d-analysis/AnalysisTab.jsx`).
4. Call it also at the end of the action that sets `verticalAxis` (near `AnalysisStore.js:337`).

**CameraRig** (start from this; keep its rules):

```jsx
import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { useAnalysisStore } from '../AnalysisStore';
import { fitCamera, upVector, viewDirection } from './cameraMath.js';

const v3 = (a) => new THREE.Vector3(...a);
function pointsFor(state, kind, extra) {
  if (kind === 'points' && extra?.length) return extra;
  if (kind === 'selected') {
    const n = state.nodes[state.selectedNodeId];
    if (n) return [n.pos];
    const ends = state.segments.filter((s) => state.selectedSegmentIds.has(s.id))
      .flatMap((s) => [state.nodes[s.startNode]?.pos, state.nodes[s.endNode]?.pos]).filter(Boolean);
    if (ends.length) return ends;
  }
  return Object.values(state.nodes).map((n) => n.pos);
}

export function CameraRig() {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const verticalAxis = useAnalysisStore((s) => s.verticalAxis);
  const command = useAnalysisStore((s) => s.cameraCommand);
  const controls = useRef(null);
  const anim = useRef(null);
  // Before <OrbitControls> is built: it reads camera.up only once, when it is created.
  useMemo(() => { camera.up.set(...upVector(verticalAxis)); }, [camera, verticalAxis]);

  const start = (kind, view, extra, animate) => {
    const state = useAnalysisStore.getState();
    const points = pointsFor(state, kind, extra);
    if (!points.length || !controls.current) return;
    const target = controls.current.target, now = camera.position.clone().sub(target);
    const direction = view ? viewDirection(view, verticalAxis)
      : now.lengthSq() > 1e-6 ? now.normalize().toArray() : viewDirection('iso', verticalAxis);
    const maxOd = Math.max(0, ...state.segments.map((s) => (s.od_in || 0) * 25.4));
    const goal = fitCamera({ points, pad: 2.5 * maxOd, direction, up: upVector(verticalAxis), width: size.width, height: size.height,
      fovDeg: camera.fov ?? 50, ortho: Boolean(camera.isOrthographicCamera) });
    anim.current = { goal, t: animate ? 0 : 1, from: { position: camera.position.clone(), target: target.clone(), zoom: camera.zoom } };
  };
  useEffect(() => { if (command) start(command.kind, command.view, command.points, true); },
    [command?.seq]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { start('fit', null, null, false); }, [camera]); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame((_, delta) => {
    const a = anim.current, c = controls.current;
    if (!a || !c) return;
    a.t = Math.min(1, a.t + delta / 0.3);
    const k = 1 - (1 - a.t) ** 3;
    camera.position.lerpVectors(a.from.position, v3(a.goal.position), k);
    c.target.lerpVectors(a.from.target, v3(a.goal.target), k);
    if (camera.isOrthographicCamera) camera.zoom = a.from.zoom + (a.goal.zoom - a.from.zoom) * k;
    camera.near = a.goal.near; camera.far = a.goal.far; camera.updateProjectionMatrix();
    Object.assign(c, { maxDistance: a.goal.maxDistance, minZoom: a.goal.minZoom, maxZoom: a.goal.maxZoom });
    c.update();
    if (a.t >= 1) anim.current = null; // done: from now on only the user moves the camera
  });

  return (
    <OrbitControls key={`${verticalAxis}-${camera.uuid}`} ref={controls} makeDefault enableDamping dampingFactor={0.15}
      zoomToCursor mouseButtons={{ LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN }}
      onStart={() => { anim.current = null; }} />
  );
}
```

**AnalysisCanvas.jsx**
1. Delete `CameraController`. Inside `<Canvas>` render `<CameraRig />` and `<ViewProbe />`.
2. Ortho camera: `<OrthographicCamera makeDefault position={[5000, 5000, 5000]} near={0.1} far={1e7} />`, with no fixed zoom. CameraRig fits it.
3. HUD buttons:
   - Auto Center → `requestCamera('fit')`, test id `3d-simplified-view-fit`;
   - Zoom Selected → `requestCamera('selected')`, `3d-simplified-view-selected`;
   - Top, Front, Iso and a new **Right** → `requestCamera('fit', view)`, `3d-simplified-view-top|front|right|iso`;
   - Ortho/Persp → `3d-simplified-view-ortho`, with `aria-pressed` set when Ortho is on.
   Keep the visible texts that tests use (grep first).
4. Grid: replace drei `<Grid>` with `<gridHelper args={[size, divisions, '#334155', '#1e293b']} position={...} rotation={...} />` from `gridPlacement`.
5. View cube: inside the same `<GizmoHelper alignment="bottom-right" margin={[68, 68]}>`, use `<GizmoViewcube faces={FACES[verticalAxis]} />`. The box faces are in the order +X, −X, +Y, −Y, +Z, −Z:
   - `FACES.Y = ['Right','Left','Top','Bottom','Front','Back']`;
   - `FACES.Z = ['Right','Left','Back','Front','Top','Bottom']`.
   If clicking a cube face leaves `camera.up` different from the Up axis (A6 or A7 then fails after a cube click), keep `<GizmoViewport>` instead and say so in the PR.

**Done when**

E2E `e2e/3d-simplified-camera.spec.js` (it uses the §7 hook; wait 600 ms after a command):
- **A1 Fit, perspective:** for the L-bend and BM-01, after `3d-simplified-view-fit` every projected node lies within 5–95% of the canvas width and height, and the nodes span at least 40% of the width or the height.
- **A2 Fit, ortho:** the same as A1 after `3d-simplified-view-ortho`.
- **A3 Pan stays (L-bend):** right-drag 150 px to the right across the canvas centre (`page.mouse.down({ button: 'right' })`, 10 move steps, `up`).
  - After 1 s, every node moved right by more than 100 px and up or down by less than 30 px. In perspective, nearer points move more, so do not test for exactly 150.
  - One more second later, no node moved 2 px or more.
- **A4 Orbit stays:** left-drag 120 px. After 1 s the points have moved more than 10 px; one second later they move less than 2 px more.
- **A5 Selecting keeps the camera:** open `3d-simplified-geometry-table` and click node C's button. After 1 s, no projected node has moved 2 px or more, and `3d-simplified-properties-panel` shows "Node Properties".
- **A6 Up = Z (default), 3D route:**
  - Front: |x_C − x_D| < 3 px, and y_D < y_C (D is above).
  - Top, with Ortho on: C and D are within 3 px of each other. In perspective an off-centre vertical leg shows as a short line, so this check needs Ortho.
- **A7 Up = Y:** set `3d-simplified-support-load-vertical-axis` to Y and load the 3D route. Front: |x_B − x_C| < 3 px, and C is above B.

Unit tests `tests/calc3d-camera-math.test.js`:
- **U1** `upVector('Z')` = [0,0,1]; `upVector('Y')` = [0,1,0].
- **U2** every row of the view table, for both Up axes; each vector has unit length (1e-9).
- **U3** ortho: points (0,0,0) and (6000,0,0), direction (0,0,1), up (0,1,0), pad 0, 1000 × 500 px.
  - target (3000,0,0); halfW 3000; halfH 250 (the minimum);
  - zoom = 0.85 × min(1000/6000, 500/500) = 0.141667;
  - position (3000,0,12000).
- **U4** perspective, the same input with fov 50° → dist = 1.05 × 3000 / (tan 25° × 2) = 3377.6 mm (±0.1), so the position is (3000,0,3377.6).
- **U5** a single point (1000,2000,3000), ortho, the same view → target = that point, zoom 0.85, R 500.
- **U6** gridPlacement, Up = Z, lowest z −100, maxOd 168.3 → grid at z = −268.3 with rotation [π/2, 0, 0]. Up = Y → y = lowest y − maxOd, rotation [0, 0, 0].

---

### WP2: Box zoom, box select, double-click, keys

Fixes D4 and the keys part of D12. Size S. Needs WP1.

**Files**
- DELETE `src/3d-analysis/MarqueeZoom.jsx`.
- NEW `src/3d-analysis/view/boxStore.js`: zustand, `{ rect: null | { x0, y0, x1, y1 } }` in canvas px.
- NEW `src/3d-analysis/view/BoxTool.jsx`: inside `<Canvas>`; returns `null`; adds pointer listeners to `gl.domElement`.
- NEW `src/3d-analysis/view/BoxOverlay.jsx`: a DOM dashed rectangle, rendered in AnalysisCanvas **outside** `<Canvas>`, absolutely positioned over it.
- NEW `src/3d-analysis/view/useViewKeys.js`: called from AnalysisCanvas.
- CHANGE `view/viewOptions.js`: move the Ortho flag here (`ortho`, `toggleOrtho`) so keys and buttons share it.
- CHANGE `AnalysisCanvas.jsx`:
  - "Marquee" becomes **Box zoom**, `3d-simplified-tool-box-zoom`;
  - NEW **Box select**, `3d-simplified-tool-box-select`;
  - render `<BoxOverlay />`.
- CHANGE `NodeMesh.jsx` and `SegmentMesh.jsx`: `onDoubleClick` selects the item, then calls `requestCamera('selected')`.
- CHANGE `AnalysisStore.js`: add `selectSegments(ids, add)`, which sets `selectedSegmentIds` (or unions with it when `add` is true) and clears `selectedNodeId`.

**Rules**
1. BoxTool keeps the start and end points in `useRef`, never in `useState`. It adds its listeners when the tool turns on and removes them in the cleanup.
2. On left pointerdown: `controls.enabled = false`. On pointerup: `controls.enabled = true`, `rect = null`, and the tool goes back to `'select'`. A box under 10 px, or Esc, cancels.
3. Box zoom: take the nodes whose projected points (§7 projection) fall inside the box. If there are none, use pipe midpoints. If there are still none, do nothing. Then call `requestCamera('points', null, theirPositions)`.
4. Box select: pipes whose midpoint falls inside → `selectSegments(ids, event.shiftKey)`. If no pipe falls inside but exactly one node does → `setSelectedNode(id)`.
5. Keys, per §4.2: F, Shift+F, 1, 3, 7, 0, 5, Esc. Ignore them while Ctrl, Alt or Meta is held (WP8a adds Ctrl+Z/Y).

**Done when** (`e2e/3d-simplified-box-tools.spec.js`; record `page.on('pageerror')`, and there must be none):
- **B1** L-bend, Box zoom with a box of ±40 px around node B.
  - Node B ends up within 25–75% of the canvas.
  - The screen distance A–C grows at least 1.5×.
- **B2** Box select around the whole L-bend → the Properties header shows "(2 selected)".
- **B3** Keys:
  - after a pan, F gives A1's fit;
  - on the 3D route, 5 (Ortho on) then 7 gives A6's Top result;
  - Esc clears the selection.
- **B4** Double-click node C (at its projected point) → C ends up within 40–60% of the canvas width and height.

---

### WP3: Elbows drawn as arcs

Fixes D7. Size M. Needs WP1.

**Files**
- NEW `src/3d-analysis/view/elbowGeometry.js` (pure): `planElbows({ nodes, segments })` returns:
  - `arcs: [{ corner, legs: [segA, segB], p1, p2, center, normal, angleRad, R_mm, T_mm, od_mm, points }]`;
  - `trims: { [segId]: { start_mm, end_mm } }`;
  - `sharp: [{ corner, reason }]`.
- NEW `src/3d-analysis/ElbowMesh.jsx`:
  - geometry: `TubeGeometry` along `new THREE.CatmullRomCurve3(points.map(v3))`, tubular segments = 2 × points, radius = od/2, 16 radial segments;
  - click selects the corner node; double-click zooms to it.
- CHANGE `SegmentMesh.jsx`:
  - draw from the trimmed ends, and skip a pipe whose drawn length is under 1 mm;
  - in Component Type mode, draw a pipe in the PIPE colour when its compType is ELBOW only because an end node is an elbow. The arc carries the elbow colour.
  - Do not change the store's `compType`: the solvers use it.
- CHANGE `AnalysisCanvas.jsx`: `const plan = useMemo(() => planElbows({ nodes, segments }), [nodes, segments])`; render one `<ElbowMesh>` per arc, and pass the trimmed ends to `SegmentMesh`.
- CHANGE `NodeInspector.jsx`: for a corner, show one line:
  - "Elbow: R 229 mm, 90°. Drawn as an arc. Load cases (PCD) solves it as an arc; the other methods use a sharp corner with SIF and k.";
  - or "Sharp corner: <reason>".
- CHANGE `view/ViewProbe.jsx`: add `elbows()` (§7).
- NEW `tests/calc3d-elbow-geometry.test.js` and NEW `e2e/3d-simplified-elbows.spec.js`.

**Rules.** The picture follows the Load cases solver (`solvers/pcdArcs.js`). Import `npsOfOd` and `longRadiusMm` from there, read-only.
1. A **corner** is a node where exactly 2 pipes meet with a turn θ ≥ 1°. θ = π − (the angle between the two legs' unit vectors u1, u2, which point away from the corner).
2. **Sharp corner** (no arc, with the reason) when:
   - the node has a support (`supportKind(node.supportType || node.type)` is not null), an anchor movement, or a point mass (as `solvers/pcdLoadCases.js:72` does);
   - the two legs differ in OD or wall by more than 0.01 mm.
3. **R**: `longRadiusMm(npsOfOd(od))` when the OD is a standard NPS; otherwise 1.5 × OD.
4. **T = R·tan(θ/2)**, then clamp it:
   - T ≤ each leg's length (PCF elbows have legs exactly T long, so the arc ends on their real end points);
   - if a leg has arcs at both ends and T_a + T_b > L, scale both by L / (T_a + T_b);
   - after any clamp, R = T / tan(θ/2), so the arc stays tangent.
5. **Arc points:**
   - p1 = C + u1·T, p2 = C + u2·T;
   - centre O = C + unit(u1 + u2)·√(R² + T²);
   - n = unit((p1 − O) × (p2 − O));
   - point(t) = O + (p1 − O) turned about n by t·θ, for t = 0…1 in N = 8 + ⌈θ / 5°⌉ steps.
6. **Trims:** each leg's end at the corner moves T towards its far end.

**Done when**

Unit tests:
- **U1** L-bend (A–B 6,096 mm, B–C 3,048 mm, OD 168.3): one arc at B.
  - R = 228.6 ± 0.01, T = 228.6 ± 0.01, θ = 90°.
  - S1 end trim and S2 start trim are each 228.6.
  - Every arc point is R ± 0.01 mm from O; the first point is p1 and the last is p2.
- **U2** a 45° corner: T = 0.414214·R (±1e-6·R).
- **U3** a support on the corner → sharp, reason "support on the corner".
- **U4** OD differs → sharp, reason "the two pipes differ in size".
- **U5** a PCF-style elbow (two 228.6 mm legs at 90°) → the arc runs end to end with R = 228.6, and both legs trim to 0, so neither is drawn.
- **U6** two 90° NPS 6 corners 300 mm apart on one leg (228.6 + 228.6 > 300) → T = 150 each and R = 150 / tan 45° = 150.

E2E:
- L-bend → `elbows()` returns `[{ corner: 'B', R_mm: 228.6, angle_deg: 90, drawn: 'arc' }]` (R to 0.1).
- BM-01 → every elbow node shows `drawn: 'arc'`, or `'sharp'` with a reason.
- No page errors.
- Put a before/after screenshot in the PR.

---

### WP4: Support symbols that read like a pipe-stress tool

> Superseded 2026-12-19: the symbols now follow `docs/GRAPHIC_MAPPING.md`.


Fixes D8. Size M. Needs WP1.

**Files**
- REWRITE `src/3d-analysis/model/supportGlyphParts.js` (pure):
  - signature: `supportGlyphParts({ kind, held, verticalAxis, pipeAxis, od_mm, gap_mm = 0, scale = 1 })` → `{ s, parts }`;
  - part shapes: `box {size}`, `arrow {from, to, color}` (the tip is at `to`), `plate {center, normal, size:[w,t,d]}`, `collar {axis, radius, tube}`, `coil {from, to, radius, turns}`, `ring {axis, radius, color}`;
  - coordinates are relative to the node.
- REWRITE `src/3d-analysis/SupportGlyph.jsx`:
  - draws the parts with `meshBasicMaterial toneMapped={false}`;
  - click → `setSelectedNode(node)`; double-click → zoom;
  - shows the tag (drei `Html`, `pointer-events: none`) when `showSupportTags` is on.
- UPDATE `tests/support-glyph.test.js` to the new output. Keep its purpose: the drawn directions are the `resolveRestraint` result.
- CHANGE `view/viewOptions.js`:
  - add `symbolScale` (0.5, 1, 2 or 4; default 1) and `showSupportTags` (default true);
  - HUD select `3d-simplified-symbol-scale` and checkbox `3d-simplified-support-tags`.
- CHANGE `view/ViewProbe.jsx`: add `supports()` (§7).

**Definitions**
- s = OD (mm) of the largest pipe at the node × `symbolScale`; 168.3 if unknown.
- v = the Up unit vector.
- a = the unit direction of the first pipe at the node.
- The pipe is **axis-aligned** when a is within 10° of a global axis.
- l = unit(a × v). For a vertical pipe (|a·v| > 0.98), l = global X.

**What to draw** (each held translation is an arrow pointing at the pipe surface; arrow shaft radius 0.075s, head length 0.4s, head radius 0.175s; colour by the global axis the arrow lies along: X #ff3b3b, Y #39ff6a, Z #22d3ee)

| What is held | Parts |
|---|---|
| Anchor (all six) | One box, edge 1.4s, #1e90ff at opacity 0.55. Nothing else. |
| Vertical, one way (kind rest or spring) | An arrow from −v·2.0s to −v·0.5s (the tip touches the pipe bottom), plus a plate under its tail: centre −v·2.05s, normal v, size [1.2s, 0.1s, 1.2s]. A spring uses a coil (radius 0.3s, 5 turns, #f59e0b) from −v·0.5s to −v·2.0s instead of the shaft. |
| Vertical, both ways | Two arrows: from −v·2.0s to −v·0.5s, and from +v·2.0s to +v·0.5s. |
| Lateral (l) | Two arrows: from ±l·2.0s to ±l·0.5s. |
| Axial (a) | A collar at the node (torus radius 0.6s, tube 0.08s, around a), plus two arrows beside the pipe pointing at it: from l·0.9s ± a·2.0s to l·0.9s ± a·0.7s. |
| Held rotation (not an anchor) | A ring about that global axis, radius 0.9s, in the axis colour. |
| Vertical pipe with a rest or spring | The collar, plus one arrow beside the pipe at +l·0.9s pointing up, with its tip at −v·0.1s. |
| Pipe not axis-aligned | The fallback: one double arrow per held global axis through the node, from −1.6s to +1.6s. |
| Gap g > 0 | The tip stops at 0.5s + max(g, 0.1s) instead of 0.5s. |

- One way or both ways: the same rule as today (`oneWay = kind is rest or spring`). If the solver treats a guide's vertical as one way, change it in that one place.
- **Tag:** `<node label> <short kind>` + "+LS" when axial is held + " gap 3 mm" + " μ 0.3" when set, at +v·1.3s. Short kinds: A (anchor), R (rest), G (guide), S (spring).

**Done when**

Unit tests:
- **U1** anchor → exactly one box, edge 1.4s.
- **U2** rest on an X pipe, Up Z, OD 168.3 → one arrow pointing +Z (tip at z = −84.15, tail at z = −336.6) and one plate at z = −345.0.
- **U3** guide on an X pipe → two vertical arrows (both ways) and two Y arrows with their tips at y = ±84.15.
- **U4** X pipe with x held → a collar and two axial arrows beside the pipe.
- **U5** spring → a coil and a plate, no arrow shaft.
- **U6** a vertical pipe with a rest → a collar and one arrow offset by 0.9s.
- **U7** scale: for OD 610 vs OD 60.3, every size and offset is 610 / 60.3 times larger.
- **U8** a 3 mm gap on a rest (OD 168.3) → the tip is at −v·100.98 (0.5s + 0.1s).
- **U9** a pipe at 45° in plan with a rest → the fallback double arrows.

E2E: on BM-01, `supports()` lists every support node, each with at least one part. Clicking a support at its `screen` point selects that node, and Properties shows its support editor.

---

### WP5: Model Browser (the left pane)

Fixes D10. Size M. Needs WP1 and WP3.

**Files**
- NEW `src/3d-analysis/browser/browserTree.js` (pure): `browserTree({ nodes, segments, elbowPlan, results, query })` → `[{ key, title, count, rows: [{ kind, id, text, nodeId?, segmentId? }] }]`.
- NEW `src/3d-analysis/browser/ModelBrowser.jsx` (split out `BrowserSection.jsx` if it would pass 150 lines).
- CHANGE `AnalysisTab.jsx`: a left `<aside data-testid="3d-simplified-model-browser">` before `<AnalysisCanvas />`.
  - collapse button `3d-simplified-browser-toggle`; collapsed width 40 px (copy the right dock's collapsed code, `AnalysisTab.jsx:435-450`);
  - a resize separator (copy `AnalysisTab.jsx:422-433`);
  - width 240 px by default, 180–420 px.
- CHANGE `AnalysisStore.js`: add `hoverId: null` and `setHoverId(id)`; add `selectSegments` if WP2 has not.

**Sections, in this order (each one collapsible, with a count):**

| Key | Rows (example text) |
|---|---|
| nodes | `110 · Rest` |
| pipes | `S3 · 100→110 · 168.3×7.11 · 6.10 m` |
| elbows | `B · R 229 · 90°` or `B · sharp (support)` (from WP3's plan) |
| supports | `110 · Rest · +Z` |
| fittings | tees, valves, flanges and reducers, by compType |
| cases | the load cases from the load-case editor, if any |
| results | only the results that exist: support loads (method name), code stress (worst ratio per category), per-leg stress (worst ratio), flange checks, nozzle checks, modes (f1 Hz) |

**Behaviour**
- Search filters the rows in every section, case-insensitive, on id, label and text.
- Click → select (Shift or Ctrl adds pipes). Double-click → select, then `requestCamera('selected')`.
- Hover → `setHoverId`, and the canvas highlights that item.
- A results row → sets the colour mode (stress results → `'stress'`) and scrolls the dock to that card (reuse `scrollToSection`).
- The open/closed sections are kept in localStorage under `calc3d.browser.open`.
- Test ids: `3d-simplified-browser-search`, `3d-simplified-browser-section-<key>`, `3d-simplified-browser-row-<kind>-<id>`.

**Done when**

Unit tests:
- **U1** L-bend → nodes 3, pipes 2, elbows 1, supports 2.
- **U2** BM-01 → nodes 20, pipes 19.
- **U3** searching "c" on the L-bend leaves only the rows that contain "c".

E2E `e2e/3d-simplified-model-browser.spec.js`:
- click the node C row → Properties shows node C;
- double-click the pipe S2 row → S2's projected length grows at least 1.5×;
- collapse, then expand → the canvas width changes, and after F, A1's fit still holds;
- every existing 3D Calc e2e spec still passes.

---

### WP6: Hover tip, node markers, labels, selection look

Fixes D9 and D14. Size S–M. Needs WP1, WP3 and WP4.

**Files**
- NEW `src/3d-analysis/view/hoverInfo.js` (pure): `hoverLines({ kind, id, state, unitSystem })` → `string[]`.
- NEW `src/3d-analysis/view/HoverTip.jsx`: DOM, outside `<Canvas>`, follows the mouse at a 12 px offset; test id `3d-simplified-hover-tip`.
- CHANGE `NodeMesh.jsx`:
  - radius = 0.6 × the largest OD at the node (at least 15 mm);
  - a plain node (no support, not an elbow or tee) uses 0.35 × OD at 50% opacity;
  - labels follow `viewOptions.labels`: `'all'`, `'supports'` or `'none'`. The default is `'all'` up to 60 nodes, else `'supports'`. A selected or hovered node always shows its label. HUD select `3d-simplified-labels`.
- CHANGE `SegmentMesh.jsx`, `ElbowMesh.jsx` and `SupportGlyph.jsx`:
  - hover → `setHoverId`, plus the pointer position for the tip;
  - a selected item gets a white outline (drei `<Outlines thickness={3} color="white" />`) and keeps its colour (no more orange).

**Tip lines** (metric shown; imperial uses in and lbf; use thousands separators):
- Pipe: `Pipe S3 · 168.3 × 7.11 mm · A106-B · L 6,096 mm`, plus, when present, `Code stress worst 0.62 (EXP)`, `Per-leg ratio 0.41`, `OPE move 3.1 mm`.
- Node: `Node 110 · Rest (+Z) · μ 0.3`, plus `SUS Fz −4,206 N` and `OPE move dx 3.1 dy −0.4 dz 0.0 mm` when present.
- Elbow: `Elbow B · R 228.6 mm · 90°`, or `Corner B · sharp: support on the corner`.
- Support symbol: the same as its node.

**Done when**
- Unit tests for `hoverLines`: a pipe, a node with a support load, an elbow.
- E2E: hovering node C shows a tip containing "C"; moving away hides it.

---

### WP7a: Legend, result case, deflected shape per case

Fixes D11. Size M. Needs WP1 (and PR #49 for the code-stress line).

**Files**
- NEW `src/3d-analysis/view/resultView.js` (pure):
  - `resultCases(supportLoads, codeStress)` → `[{ id, label, nodeDisplacements }]`, taken from `supportLoads.loadCases.cases`, else from `codeStress.cases`, else `[]`;
  - `legendFor({ colorMode, calcMethod, codeStress, legResults, maxMove_mm, caseId })` → `{ title, kind: 'chips'|'bands'|'gradient', items, note }`.
- NEW `src/3d-analysis/view/Legend.jsx`: DOM, bottom-left over the canvas; test id `3d-simplified-legend`.
- CHANGE `view/viewOptions.js`: add `resultCase` (null means OPE if present, else SUS, else the first case) and `deflectScale` (null means auto).
- CHANGE `DeflectedShape.jsx`:
  - when cases exist, use the picked case's `nodeDisplacements`; otherwise keep today's frame weight case;
  - button text "Deflected OPE ×120", with a `data-case` attribute;
  - scale input `3d-simplified-deflected-scale` (a number; empty means auto);
  - when the button is disabled, show its reason as visible text, not only as a tooltip.
- CHANGE `AnalysisTab.jsx`:
  - case select `3d-simplified-result-case`, hidden when there are no cases;
  - the colour select gains "Movement" (`value="disp"`), only when cases exist.
- CHANGE `SegmentMesh.jsx` and `ElbowMesh.jsx`: in `'disp'` mode, colour by the larger end movement in the picked case, on 5 steps from #3b82f6 (0) to #ef4444 (max).
- **The one allowed exception to rule 3:** in `store/codeStressRun.js` `codeStressOf`, add `cases` (id, label, nodeDisplacements) from the same solve. This is view data from a store file; no number changes.

**Legend**

| Colour mode | Legend |
|---|---|
| Component Type | One chip per type present: Pipe, Elbow, Tee, Valve, Flange, Reducer |
| Stress (B31.3 code) | Bands "< 0.5", "0.5–1.0", "≥ 1.0", plus grey "no ratio: <why>" (running / no allowables source / not run) |
| Stress (per leg) | The same bands, plus "ratio = Sb / Sa" |
| Movement | A gradient from 0 to the max in mm, the case name, and "drawn ×k" when the deflected shape is on |

**Done when**
- Unit tests for `resultCases` and `legendFor`.
- E2E `e2e/3d-simplified-results-view.spec.js` on the L-bend:
  - with Support loads = Load cases (PCD): the case select lists the cases the run returned; picking OPE enables the deflected toggle with `data-case="OPE"`; the legend is visible; colour "Movement" → the legend title contains "mm";
  - switching Support loads to Three-moment hides the case select, and the legend still matches the colour mode.

---

### WP7b: Loads at supports, and table ↔ canvas links

Size S–M. Needs WP7a.

**Files**
- NEW `src/3d-analysis/view/SupportLoadArrows.jsx`, inside `<Canvas>`. HUD toggle `3d-simplified-show-loads`.
  - At each support row of the picked case (`loadCases.cases[i].rows`: `nodeId`, `F_N {X,Y,Z}`), draw one arrow from the node along the force the support puts on the pipe. Without cases, use the method's own support rows (read their fields in `SupportLoadTable.jsx`).
  - Arrow length = 3s × |F| / max|F|, colour #f59e0b.
  - A drei `Html` label with the value: "4.21 kN", or lbf.
- CHANGE the result tables `SupportLoadTable.jsx`, `LoadCaseSupportTable.jsx`, `CodeStressTable.jsx`, `FlangeCheckTable.jsx` and `NozzleResult.jsx`:
  - each row gets `data-node-id` or `data-segment-id`;
  - a click selects that item, then calls `requestCamera('selected')`;
  - the selected item's row gets `bg-sky-900/40`;
  - a code-stress row "elbow B" selects node B.

**Done when**
- Unit test: arrow lengths scale with |F|, and the largest is 3s.
- E2E on the L-bend with Load cases (PCD):
  - clicking support C's table row selects C and centres it (40–60%);
  - the loads toggle shows 2 arrows, and in SUS both anchor arrows point up (+Z).

---

### WP8a: Undo and redo

Fixes the rest of D12. Size M.

**Files**
- NEW `src/3d-analysis/store/history.js` (pure): `createHistory(limit = 50)`, `push`, `undo`, `redo`.
- CHANGE `AnalysisStore.js`:
  - `history` state, plus `pushHistory()`, `undo()` and `redo()`.
  - A snapshot holds exactly the fields the project file saves (read the save function in `project/calc3DProject.js`).
  - Every edit action calls `get().pushHistory()` before it changes anything. Find them with grep; they include `setNodeSupport`, `setNodes`, `splitSegmentAtPoint`, `convertNodeToAnchor`, `setLoadCases`, the segment and params setters, and the actions behind GeometryTable, SegmentInspector, NodeInspector and ConfigPanel.
  - A number field pushes once per commit (on blur or Enter), not once per key.
  - `undo` and `redo` restore a snapshot, then call `get().runAnalysis()`. A new edit clears redo. Loading a model clears the history.
- HUD buttons `3d-simplified-undo` and `3d-simplified-redo`, disabled when there is nothing to undo or redo.
- Keys Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z in `useViewKeys`. Not inside inputs: there the browser's own text undo applies.

**Done when**
- Unit tests: push, undo, redo, the limit of 50, and a new edit clearing redo.
- E2E on the L-bend:
  - change node C's X in the geometry table; Ctrl+Z brings X back, and the support table shows its first value again; Ctrl+Y applies the edit again;
  - Save and Open still round-trip.

---

### WP8b: Support tool and right-click menu

Fixes D13. Size M. Needs WP2 and WP4.

**Files**
- CHANGE `AnalysisCanvas.jsx`:
  - "Add Anchor" becomes the **Support** tool, `3d-simplified-tool-support`, next to a kind select `3d-simplified-tool-support-kind` (Anchor, Rest, Guide, Spring, None);
  - delete the dead `InteractivePlane` (`AnalysisCanvas.jsx:124-140`).
- CHANGE `NodeMesh.jsx`: in the Support tool, a click calls `setNodeSupport(id, { supportType: kind })` (read `applySupportEdit` for the patch shape). None removes the support.
- CHANGE `SegmentMesh.jsx` and `AnalysisStore.js`: in the Support tool, a click calls `splitSegmentAtPoint(id, point)`, which now returns the new node id, then sets that node's support kind.
- NEW `src/3d-analysis/view/ContextMenu.jsx`: DOM, outside `<Canvas>`; its state (`{ x, y, kind, id }` or null) lives in `viewOptions`.
  - **Opening:** in R3F `onContextMenu` on a node, pipe, elbow or support, open only when `e.delta <= 4`, so a right-drag still pans.
  - **Items:** "Zoom to" (`3d-simplified-ctx-zoom`); "Support ▸ Anchor / Rest / Guide / Spring / None" (`3d-simplified-ctx-support-<kind>`); "Split pipe here" (pipes only, `3d-simplified-ctx-split`); "Edit in Sketcher" (`3d-simplified-ctx-sketcher`, the same as the toolbar button).
  - **Closing:** Esc, a click elsewhere, or the wheel.

**Done when** (E2E, L-bend):
- the Support tool with Rest, then a click mid-way along S1 → a new node with a Rest (the browser's Supports count becomes 3, and the symbol shows);
- right-click B → Support ▸ Guide → B is a guide;
- Esc closes the menu;
- a right-drag still pans (A3 passes).

---

### WP8c: Model check

Size S–M. Needs WP3 and WP5.

**Files**
- NEW `src/3d-analysis/model/modelCheck.js` (pure) → `[{ level: 'error'|'warning'|'info', code, text, nodeId?, segmentId? }]`.
- NEW `src/3d-analysis/ModelCheckCard.jsx`: the top card of the dock, test id `3d-simplified-model-check`. Clicking a row selects and zooms.
- CHANGE `browser/ModelBrowser.jsx`: a "Checks" section with the same rows.
- CHANGE the Run button: a red count badge when there are errors. It still runs.

**Checks**

| Code | Level | Check |
|---|---|---|
| E1 | error | A pipe shorter than 1 mm |
| E2 | error | A node with no pipe |
| E3 | error | A pipe with no OD, wall or material |
| E4 | error | No support in the model |
| W1 | warning | Two nodes closer than 1 mm that are not joined |
| W2 | warning | Code stress is picked and the allowables have no source |
| W3 | warning | A corner kept sharp (WP3), with its reason |
| I1 | info | A free end (one pipe, no support) |

**Done when**
- Unit tests, one per check.
- E2E: the L-bend has no errors. Set C's coordinates equal to B's in the geometry table → E1 appears; clicking it selects the pipe.

---

## 6. Part B: professional features, ranked by ROI

ROI = value to a trainee or designer ÷ effort. High means the engine already computes the data, and only the view is missing.

| ID | Feature | Why it matters | Data already there? | Size | ROI |
|---|---|---|---|---|---|
| H1 | Results table drawer: movements, support loads and code stress per case; sort, filter, CSV; click locates | This is how engineers review a run | Yes: `loadCases.cases[].rows / nodeDisplacements`, `codeStress.code` | M | **High** |
| H2 | Support load schedule (CSV) for civil and structural | The main deliverable of a support study | Yes | S | **High** |
| H3 | Stress summary: worst 10, and the max per category; click locates | The answer in one look | Yes | S | **High** |
| H4 | Status bar: selection, units, Up, methods, run state and time | You always know what you are looking at | Yes | S | **High** |
| H5 | Report pictures: an iso snapshot with colours and legend | Reports need a picture | Canvas + report pipeline | S–M | **High** |
| H6 | Spring design aid: hot load, travel, cold load, load variation | Springs are the most common design task | Yes (OPE and SUS cases) | S–M | **High** |
| H7 | Thermal growth view: animate the OPE shape; movement labels | Shows why loads move | Yes (WP7a) | S | **High** |
| M1 | Spreadsheet element input (CAESAR-style rows, values carried forward) | Fast input from scratch | Build path exists (Sketcher import) | L | Medium |
| M2 | Occasional loads: uniform g (seismic) and wind on projected area → OCC | A complete B31.3 set | The OCC case exists | M | Medium |
| M3 | Section box, hide, isolate | Big models | Pattern in `src/utils/viewer3d.js:12-27` | M | Medium |
| M4 | Measure: distance, ΔX/ΔY/ΔZ, elevation | Checking input | — | S–M | Medium |
| M5 | Animated mode shapes | Dynamic screening | Frequencies yes; check that shapes exist in `solvers/pcdModal.js` | M | Medium |
| M6 | Compare two runs (A/B table, colour by change) | Design iterations | — | M | Medium |
| M7 | Big models: instanced pipes, fewer labels, render on demand | 5,000 pipes at 30 fps or more | — | M | Medium |
| M8 | Flange and nozzle markers in 3D, coloured by their check | Finds the problem spots | Checks exist | S–M | Medium |
| M9 | Export the edited model as PCF | Hand back to design | `src/pcf/pcfSerializer.js` | M | Medium |
| M10 | Units switch in the HUD (mm/in, N/lbf) | Mixed teams | `projectUnitSystem` setting | M | Medium |

**Not now (low ROI):** realistic rendering, VR/AR, multi-user editing, isometric drawings, time-history dynamics, cloud runs.

### Short specs for the High items (each one PR; same §1–§2 rules)

**H1 Results table drawer** (`3d-simplified-results-drawer`): a bottom drawer under the canvas, collapsible, 240 px high.
- **Tabs:**
  - Movements: node, dx, dy, dz in mm, rx, ry, rz in mrad.
  - Support loads: node, kind, Fx, Fy, Fz in N, Mx, My, Mz in N·m, state (holding / sliding / lifted off).
  - Code stress: location, category, S and allowable in MPa, ratio, i.
- **Controls:**
  - the case select is shared with WP7a;
  - click a column header to sort;
  - filters "ratio ≥ 0.8" and "lifted off";
  - CSV download `3d-simplified-results-csv`;
  - a row click locates the item.
- **Done when:** on the L-bend, every value equals the matching dock card value, and the CSV has the same rows.

**H2 Support load schedule** (`3d-simplified-support-schedule`, in the Support card): a CSV with one row per support.
- **Columns:** tag, node, kind, X/Y/Z position; per case Fx…Mz; max and min vertical; "lifted off in <case>"; μ; gap; method name.
- **Header:** units, date and model name.
- **Done when:** the L-bend gives 2 rows, and the SUS vertical values equal the table's.

**H3 Stress summary:** a card at the top of the Stress section.
- **Contents:** "Worst 10" rows (location, category, ratio), and one line per category: "SUS max 0.41 at S2 · EXP max 0.62 at elbow B".
- **Wording:** "over the allowable" or "within the allowable" only.
- **Data:** `codeStress.code` (code stress method), else `legResults`. Click locates.

**H4 Status bar** (`3d-simplified-status-bar`): one line under the canvas, for example `Selected: Node C (anchor) · mm, N · Up Z · Stress: B31.3 code stress (PCD) · Support loads: Load cases (PCD) · Solved in 0.42 s`. Other run states: `Running…`, and `Changed: updating results`.

**H5 Report pictures:** an "Add picture" button.
- **Capture:** render once, then call `gl.domElement.toDataURL('image/png')`. Set `gl={{ preserveDrawingBuffer: true }}` on `<Canvas>`, or capture right after a render.
- **Report:** add it as an image section through `reporting/create3DSimplifiedReport.js`, with the legend text below it.
- **Done when:** the export contains an `image/png` picture of the model.

**H6 Spring design aid** (`3d-simplified-spring-aid`): for each spring support:
- hot load = the OPE vertical reaction;
- travel_up = the vertical move in OPE − the vertical move in SUS (along +Up);
- for a rate k (input, N/mm): cold load = hot + k·travel_up, variation = |k·travel_up| / hot, OK when ≤ 25%;
- show the largest rate that passes: k ≤ 0.25·hot / |travel_up|.
- **Hand check (unit test):** hot 10,000 N, travel_up 20 mm, k 100 N/mm → cold 12,000 N, variation 20%, OK; the largest rate that passes is 125 N/mm.

**H7 Thermal growth:** an "Animate" button next to Deflected.
- The shape goes 0 → ×k → 0 once per second.
- Labels show the moves at supports and free ends ("dx 12.3 mm").
- It uses WP7a's case data.

The Medium items get a full spec like Part A when the owner picks one.

---

## 7. Test hook (WP1 adds it; later WPs extend it)

`src/3d-analysis/view/ViewProbe.jsx` is rendered inside `<Canvas>` and returns `null`. It works only when `window.__SIMPLIFIED_ANALYSIS_E2E__ === true`:

```jsx
import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useAnalysisStore } from '../AnalysisStore';

export function ViewProbe() {
  const camera = useThree((s) => s.camera), size = useThree((s) => s.size), controls = useThree((s) => s.controls);
  useEffect(() => {
    if (typeof window === 'undefined' || window.__SIMPLIFIED_ANALYSIS_E2E__ !== true) return undefined;
    const project = (p) => { const v = new THREE.Vector3(...p).project(camera); return [((v.x + 1) / 2) * size.width, ((1 - v.y) / 2) * size.height]; };
    window.__SIMPLIFIED_ANALYSIS_VIEW__ = {
      size: () => ({ width: size.width, height: size.height }),
      project: () => Object.fromEntries(Object.entries(useAnalysisStore.getState().nodes).map(([id, n]) => [id, project(n.pos)])),
      camera: () => ({ position: camera.position.toArray(), target: controls?.target?.toArray() ?? null, up: camera.up.toArray(), zoom: camera.zoom, ortho: Boolean(camera.isOrthographicCamera) }),
      // WP3: elbows: () => [{ corner, R_mm, angle_deg, drawn: 'arc'|'sharp', reason }]
      // WP4: supports: () => [{ node, kind, parts, screen: [x, y] }]  (screen = projection of the first part's centre)
      // WP7b: loads: () => [{ node, F_N: [x, y, z] }]
    };
    return () => { delete window.__SIMPLIFIED_ANALYSIS_VIEW__; };
  }, [camera, size, controls]);
  return null;
}
```

Points are in CSS px from the canvas's top-left corner. In e2e, add the canvas `boundingBox()` x and y to get page coordinates.

---

## 8. Report and PR text

Report to the owner in plain short words:
1. what changed (3–6 bullets);
2. test results (each check from §2.4, with numbers);
3. a before/after screenshot;
4. anything not done or not checked;
5. one question: "Push and open the PR?"

PR title: `3D Calc UI: <WP id> <what it does>`. PR body:

```markdown
## <WP id>: <title>
**What changes**
- ...
**Numbers:** no number moves. No solver, vendor or benchmark file changed (C4), and check:full passes.
**Checks:** lint 0 errors · unit <file> n/n · check:full 0 failures · build OK (start chunk X kB, ±Y kB) · new e2e n/n · CI list n/m (v16-pcfx needs port 5173)
**Screenshots:** before / after
🤖 Generated with [Claude Code](https://claude.com/claude-code)
```

---

## 9. Stop and ask the owner when

- a step needs a change under `solvers/`, `core/solvers/`, `vendors/`, `benchmarks/` or `reports/`;
- an existing e2e test fails, and fixing it would change what it checks;
- any report or benchmark number changes;
- a file would pass 150 lines and the WP does not say how to split it;
- drei or three does not behave as written here (view cube faces, `zoomToCursor`, `Outlines`, GridHelper rotation);
- you need wording, colours or data that this spec does not give;
- two "Done when" lines contradict each other.

---

## 10. Choices already made in this spec (the owner can change them)

1. **Elbows:** drawn where the Load cases solver uses arcs, and PCF elbows on their real tangent points. A corner with a support stays sharp, as in the solver.
2. **Mouse:** left orbit; right or middle pan; wheel zooms at the cursor.
3. **Keys:** F, Shift+F, 1/3/7/0, 5, Esc, Ctrl+Z/Y.
4. **Symbols:** sized by the pipe OD, with a ×0.5–×4 size option. Each held direction is an arrow pointing at the pipe surface.
5. **Toolbars:** the existing rows stay as they are in Part A, so no test id moves.
