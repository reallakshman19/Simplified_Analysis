# Handover: LOADCALC ⇄ Simplified port, 2026-12-06

For the next agent or engineer picking up this work.
- [PORT_MAP.md](../PORT_MAP.md) holds the full port list, both ways (A1–A7, B1–B4), with hand checks.
- [TRAINEE_WALKTHROUGH.md](../TRAINEE_WALKTHROUGH.md) records a trainee's first pass through the app.
- Both are in the working copy at the repo root and are **not committed yet**.

## 1. Summary

**Owner's concept:**
- **LOADCALC** is the engineer's tool, as automated as possible.
- **Simplified** is for a trainee or designer: flexible, driven by UI input, and it works from scratch or from an import.
- Simplified takes LOADCALC's mature logic. LOADCALC takes Simplified's data tables.

**This session ported two pieces into Simplified's 3D Calc:**
1. LOADCALC's **three-moment (continuous span) support loads**, offered beside the existing equal share. The user picks the method.
2. LOADCALC's **valve and flange weight table**, plus **visible weight defaults**. Support loads now resolve instead of showing "Unresolved", and every filled value is listed with its source.

**Merge state:** nothing is merged yet. The work sits in a stack of three PRs: #5 ← #6 ← #7.

## 2. The concept: two tools, why port, why one agent

### 2.1 The two tools

Both tools answer the same question: what load does each pipe support carry? They answer it for different people, in different ways.

| | **LOADCALC** | **Simplified Analysis** |
|---|---|---|
| Who uses it | The engineer | A trainee or designer |
| How it works | As automated as possible. A real project goes in (line list, model, piping class) and a support load schedule comes out | Driven by what the user types or picks. Start from scratch, or import a model and change it |
| Method | **Empirical only**: hand-method rules such as continuous span and friction μ·N. No stiffness or FE solve of the whole system, which belongs to LFEA | Can use any method side by side, including a stiffness (frame) solve. You can see and change every value |
| Strength | Mature logic, proven on 1885S: three-moment spans with lift-off, friction, guides, movement, continuity checks, schedule export | Good data tables and solvers: expansion and modulus by temperature, B36.10 pipe sizes, a frame solver, 15 benchmark models, PCF import |
| Weakness (before this work) | Thin data: one expansion α for every temperature, one E, only one test model | Thin logic: 3D Calc split each pipe's weight equally between its ends, so the middle support came out 20% low. Valve weights were missing, so loads showed "Unresolved" |

Simplified is **not for training alone**. A feature stays even when a trainee cannot check it by hand.

### 2.2 Why port, and what

Each tool has what the other lacks, so we port the strong part across instead of building it twice.

**LOADCALC → Simplified (logic):**
- three-moment support loads (**done, PR #6**);
- valve and flange weights (**done, PR #7**);
- guide force as a range (3EI to 12EI);
- friction μ·N;
- plain-word messages;
- load schedule export.

**Simplified → LOADCALC (data):**
- expansion table (about +11% thermal growth at 309 °C on 1885S);
- E by temperature;
- a second test model;
- a frame-solver reference file, so LOADCALC's 10% accuracy target finally has something to compare against. LOADCALC only reads that file and never runs the solver, so it stays empirical.

**How we keep the two copies from drifting:**
- Copied code sits in a read-only folder with a hash check.
- Fixes go to the source repo first, then get copied over again.
- Each port has one hand-checked case that is tested in both repos.

The full list, with sizes and hand checks, is in [PORT_MAP.md](../PORT_MAP.md).

### 2.3 Why one agent owns both repos

1. **A port is one change that lands in two places.** The person who copies the code must know both ends: LOADCALC's mm/N/°C and Simplified's model shape, and LOADCALC's pinned 1885S results and Simplified's tests. Split between two agents, every port becomes a handoff, and handoffs are where numbers go wrong.
2. **One source of truth.** One agent decides where a fix goes first and copies it across. Two agents would each "improve" their own copy, and the copies would drift apart.
3. **The rules cross repos.** "LOADCALC stays empirical", "pinned results need the owner's yes" and "keep every method" all decide what may move between the repos. One agent who holds all of them cannot break them by accident from the other side.
4. **Shared checks.** The same hand case (2,250 / 7,500 / 2,250 N for two 6 m spans, 12 kN total) must pass in both repos. One owner keeps those in step.
5. **Less of the owner's time.** The owner gets one plan, one report and one set of questions instead of two agents asking them to referee.

**The limit:** one agent means one queue, so the two repos move one at a time, never in parallel. If speed matters later, a second agent could take a Simplified-only task, such as the UI work, that has nothing to port.

## 3. Where things are

| Item | State |
| --- | --- |
| LOADCALC `main` | `e420801`. Not changed by this work. Its `.claude/launch.json` has an uncommitted `simplified-dev` entry |
| Simplified `main` | `179270b` (PR #4 merged) |
| [PR #5](https://github.com/reallakshman19/Simplified_Analysis/pull/5) `ui/workstation-redesign` → main | **Draft**, 55 commits, +27,478 / −5,768, head `4021bed`. CI passes (U0 baseline checks, certify). Mergeable. **I own it** (owner's words: "you will own this") |
| [PR #6](https://github.com/reallakshman19/Simplified_Analysis/pull/6) `port/loadcalc-support-loads` → PR #5 branch | Open, head `1040956`. No CI run, because its base is not main |
| [PR #7](https://github.com/reallakshman19/Simplified_Analysis/pull/7) `port/loadcalc-weight-defaults` → PR #6 branch | Open, head `fbcf750`. No CI run. Mergeable |
| Local checks on PR #7's head | workflow tests 107/107, LOADCALC vendor check 5/5, benchmarks 30,267/30,267, smoke and build pass, lint 0 errors |

**Merge order:** #5 → #6 → #7. After #5 merges, retarget #6 to main so CI runs on it, then do the same for #7.
**Merging needs the owner's yes.**

## 4. What was built

### 4.1 PR #6: three-moment support loads (3 commits)

| Commit | What |
| --- | --- |
| `be94801` | Vendored LOADCALC's `src/core/empirical-continuous-span/index.js` verbatim into `src/vendors/loadcalc-empirical-span/`, with `VENDOR-MANIFEST.json` (upstream commit `e420801b…`) and a README |
| `d42365c` | 3D Calc three-moment method, method picker, vertical-axis picker, "lifted off" tag |
| `1040956` | The vendor check hashes LF-normalized text, so a Windows (CRLF) checkout passes |

Files in `src/3d-analysis/solvers/`:
- **`segmentMass.js`** (new): the mass formulas shared by every method (metal, fluid, insulation, component). A missing input leaves that term null (unresolved), never a guess.
- **`supportRoutes.js`** (new): builds routes, which are chains between nodes whose degree is not 2.
  - At a tee, the two most nearly straight pipes form the header; the third pipe is a branch.
  - Chainage is the plan (horizontal) length, so a riser adds no span.
- **`threeMomentSupportLoads.js`** (new):
  - Branches are solved before their hosts.
  - Only supports that hold in the vertical axis are used.
  - Anchors are two-way. A branch end is held by a virtual `tee:` support, and its reaction becomes a point load on the header.
  - A rest support that would pull down is released (`released: true`).
  - Method id: `SL-E-THREE-MOMENT-CONTINUOUS-SPAN`.
- **`supportLoadResult.js`** (new): one result shape for every method, with summary, routes and an imbalance diagnostic.
- **`supportLoadMethods.js`** (new): `SUPPORT_LOAD_METHODS` = EQUAL_SHARE, THREE_MOMENT.
  - The default stays **EQUAL_SHARE**. Nothing switches method on its own.
- **`supportLoadSolver.js`** (equal share): refactored to use `segmentMass.js`. Its output is unchanged.

UI:
- `AnalysisStore.js` gains `supportLoadMethod` and `verticalAxis` ('Z' by default; 'Y' and 'X' offered).
- `ModelContractPanel.jsx` gains:
  - the method select (`data-testid="3d-simplified-support-load-method"`);
  - the axis select, shown for three-moment only;
  - the method note;
  - the "lifted off" tag.

Check: `npm run check:loadcalc-vendor` (`scripts/loadcalc-vendor-check.mjs`). It does two things:
- checks the hash;
- runs the textbook cases:
  - two spans give 3/8, 10/8, 3/8 × wL;
  - three spans give 0.4, 1.1, 1.1, 0.4 × wL;
  - a lift-off case releases S2.

### 4.2 PR #7: weight defaults (3 commits)

| Commit | What |
| --- | --- |
| `b85add7` | Vendored `wtValveweights.json` into `src/vendors/loadcalc-master-data/`. 2,019 rows, 18 types, sha256 `72e26600…`, matching LOADCALC's Project Data `componentWeightSource`. Added a hash test to the vendor check |
| `c2614e1` | Three-moment: a support with `restraint[axis] === false` gets `notVertical: true` and takes no weight |
| `fbcf750` | `weightDefaults.js`, `WeightDefaultsPanel.jsx`, store and panel wiring, tests |

**`weightDefaults.js`, `applyWeightDefaults(model, settings)`:**
- It fills **only null values**; a value the user typed is always kept. It returns `{model, defaultsUsed[], diagnostics[]}`.
- What it fills:
  - OD and wall from ASME B36.10, when DN (or NPS, or OD within 1.5 mm) and the schedule are known;
  - material density by name: Alloy 825 8140, stainless 8000, carbon steel 7850 kg/m³. An unknown material stays unresolved and gets a warning;
  - fluid 1000 kg/m³, listed as "assumed water-filled";
  - insulation thickness 0, listed as "assumed bare";
  - VALVE and FLANGE weights from the LOADCALC table:
    - the class comes from the line, or else from the chosen class, marked "(assumed)";
    - `weightIncludesBody` is set, so that segment's pipe metal is not counted twice;
    - the fluid in the bore is still counted;
  - fittings (elbow, tee, reducer …) get component weight 0, listed as "counted as pipe of the same length".
- Settings: `{enabled: true, fluidDensity_kg_m3: 1000, ratingClass: 150, valveType: 'Flanged Gate Valve', flangeType: 'Weldneck Flange'}`.
- **Panel:** an on/off switch, fluid density, class, valve type, flange type, and a collapsible list of "N default values used" showing segment, value and source.

### 4.3 Hand checks (all in tests)

| Case | Expected | Test |
| --- | --- | --- |
| Two 6 m spans, 6" Sch 40 CS, empty | 3/8, 10/8, 3/8 of 1,663 N = 624 / 2,079 / 624 N | `tests/three-moment-support-loads.test.js` |
| Same, equal share | 1/2, 1, 1/2 (unchanged) | same |
| Side guide (z free) mid-span | guide 0; each end gets one span weight | same |
| 6" Sch 40 CS, 6 m, water-filled | 169.6 kg steel + 111.8 kg water = 281.4 kg | `tests/weight-defaults.test.js` |
| 6" flanged gate valve | 88 kg at class 150, 146 kg at class 300 | same |
| Two water-filled spans, defaults on | middle support = 1.25 × 281.43 kg × g; 10 defaults used; with defaults off, unresolved | same |

### 4.4 Browser check (BM-01 in 3D Calc, defaults on)

- **Equal share** resolves all 7 supports.
- **Three-moment:**
  - total weight 15,339.845 N against total reaction 15,339.844 N (imbalance 0.001 N);
  - 71 defaults used.
- **Why guides 110, 210 and 310 get 0 N under three-moment:**
  - BM-01 gives them `{x/y, z: false}`, so they are side guides.
  - BM-01 lies flat in plan (all z = 0), so Z-up is the right axis.
  - Equal share ignores restraint direction and gives them about 3,000 N each. It is kept as is, per the owner's rule to keep every method.
- **Not yet seen in the browser:** the "not vertical" tag. It is covered by a test only.

## 5. How to run

The dev server, from LOADCALC's launch.json:
- `node D:/Simplified_Analysis/node_modules/vite/bin/vite.js D:/Simplified_Analysis --port 5180`
- It serves http://localhost:5180/Simplified_Analysis/.
- To reach 3D Calc with a model: Sample → BM-01 → Sketcher → Push 3D Calc.

The checks, from `D:\Simplified_Analysis`. Set `npm_config_cache=D:/CodeE/_cache/npm` first; npm cache, temp files and logs go under `D:\CodeE\_cache\`.

| Command | Expect |
| --- | --- |
| `npm run -s check:workflows` | 107 pass |
| `npm run -s check:loadcalc-vendor` | 5 pass |
| `npm run -s check:smoke` | OK |
| `npm run -s benchmark:all` | 30,267 / 30,267 |
| `npm run -s lint` | 0 errors (80 older warnings) |
| `npm run -s build` | builds |

**After a benchmark or build run**, put the reports back with `git checkout -- reports`, and delete `reports/all-engineering-benchmarks-local.json`.

## 6. Gotchas

- **CRLF:** the repo uses `core.autocrlf=true`, so the index has LF and the working copy has CRLF.
  - A script edit that matches `\n` breaks files. Normalize to LF, edit, then write back with CRLF.
  - Hash checks must normalize line ends first. The old `check:pcd` still fails on Windows for this reason. That predates this work and is not fixed.
- **Shell escaping:** it eats regex backslashes (`\bflange\b` became `bflangeb`). Write regexes with the Write or Edit tools, not inline in a shell.
- **Browser pane:**
  - It auto-cancels `confirm()` dialogs.
  - A hot reload wipes the 3D Calc model, so it has to be loaded again.
- **Viewer axes:** the viewer shows Y-up, but the data is Z-up. Not fixed.
- **Session scratch folder:** it may not exist. Use `D:\CodeE\_cache\tmp`.

## 7. Owner rules in force

- **Plain, short words.**
- Each report ends with: what was done, what failed or is unverified, and one question with its choices.
- **Hand-check numbers. Commit small.**
- **Push, open a PR, or merge only on the owner's yes.**
- **Keep every calculation method.** Never drop one, even if it cannot be checked by hand. Show methods side by side.
- **LOADCALC stays empirical.** No beam solver, and no FE or stiffness solve of the whole system inside it.
  - Simplified's frame solver may only give LOADCALC an **outside reference file** (like a CAESAR II file).
- **LOADCALC pinned results** (`tests/e2e/expected-1885s.mjs`): changing one needs a before/after table and the owner's yes first.
- **Accuracy target:** per-support loads within about 10% of a continuous-beam reference.
- **No client documents, secrets or personal details** in commits or external requests.
- **Copied code (vendoring):**
  - LOADCALC code goes into a read-only folder with a manifest and a hash check.
  - Fixes go to LOADCALC first, then are copied over again.

## 8. Open items

**Done in step 1 (2026-12-06, on PR #7's branch):**
- "Not vertical" tag seen in the browser on BM-01 (three-moment, Z up): guides 110, 210 and 310 read "0 not vertical"; weight 15,339.845 N against reaction 15,339.844 N; no console errors.
- `check:pcd` passes on Windows (`eb32373`): LF-normalised hashes, '/' path keys, file-URL import.
- `PORT_MAP.md`, `TRAINEE_WALKTHROUGH.md` and this note committed.

**Unverified:**
- CI on PR #6 and PR #7. It runs only once their base is main.

**Uncommitted:**
- LOADCALC's `.claude/launch.json` (local dev-server entry, not needed in the repo).

**Known gaps:**
- Equal share ignores restraint direction (see 4.4). It is kept as is, but a "takes vertical load?" note in its table would help.
- The viewer shows Y-up while the data is Z-up.
- SA825 has no expansion or modulus values in Simplified's tables.

**Owner questions:**
1. ~~Make three-moment the default method in 3D Calc?~~ **Decided 2026-12-06: yes.** 3D Calc opens on three-moment; equal share and frame stay selectable.
2. What is the source of Simplified's expansion and modulus tables? They match B31.3 Table C-1 at 300 °F. Where should SA825 values come from?
3. Are the benchmark models (BM-01 to BM-15) synthetic, so one can serve as LOADCALC's second model?
4. ~~The company name and client spreadsheets are already committed in this **public** repo, from before this work. Keep them, or remove them?~~ **Decided 2026-12-06: none of them.** The spreadsheets and the company training slides are removed from the current files; they stay in git history until the owner decides on a history rewrite. The company name in method names is a separate change.
5. ~~Guide lateral force: 3EIΔ/L³, 12EIΔ/L³, or a range between the two?~~ **Decided 2026-12-06: keep the range** (3EIΔ/L³ to 12EIΔ/L³, SCREENING), with the single 3EI value beside it.

## 9. Next 5 steps (planned)

Each step is one small PR. It starts only on the owner's yes, and ends with a report.

### Step 1: Land the stack (S)

- **Do:**
  - See the "not vertical" tag on BM-01 in the browser, with a screenshot.
  - Take PR #5 out of draft. Its CI already passes.
  - With the owner's yes, merge #5, retarget #6 to main, let CI run, merge; then the same for #7.
  - Commit PORT_MAP.md, TRAINEE_WALKTHROUGH.md and this note as docs.
  - Fix `check:pcd` CRLF hashing the same way as the LOADCALC vendor check.
- **Done when:** all three PRs are merged with CI green, and `check:pcd` passes on Windows.
- **Needs the owner:** a yes for each merge, and an answer to question 4.

### Step 2: Frame solver as a third support-load method in 3D Calc (M)

**Built 2026-12-06 (branch `step2-frame-support-loads`):**
- `solvers/frameSupportLoads.js`, method `FRAME` (`SL-F-SPATIAL-FRAME-WEIGHT`).
  - It runs `solveSpatialFrame` on the weight case, with the same segment weights as the other methods.
  - Supports are two-way and hold only the directions they declare. One that pulls down is flagged "pulls down", not released.
  - A zero-length component becomes a point load at its node.
  - When the supports alone would let the pipe spin about its own axis (a straight line on pins), a 1 N·m/rad rotation spring is added at each support. This is stated in the assumptions, and a warning is given if a spring carries more than 1 N·m.
- `solvers/supportLoadCompare.js` + `SupportLoadCompareTable.jsx`: "Compare the three methods" under Support Reactions.
  - A row is flagged when it is outside 10 % of max(|frame|, 500 N).
- Sample **BM-16** (`samples/twoSpanSupportLoads.js`): equal share 3,000 / 6,000 / 3,000 N; three-moment and frame 2,250 / 7,500 / 2,250 N. All 9 values pass.
- **BM-01, defaults on:** every method totals 15,340 N.
  - Three-moment differs from the frame by −42 % to +17 % at the four vertical supports.
  - The frame holds rotation at anchors (fixed ends); three-moment treats every support as a pin, and works route by route.

- **Do:**
  - Add `FRAME` (PR #5's `solveSpatialFrame`, a stiffness solve) beside equal share and three-moment.
  - It uses the same weights (with defaults), applied as uniform loads along each segment.
  - Add a **compare table**: one row per support, with equal share, three-moment and frame in columns, and the % difference against frame.
  - Show which supports are outside 10%.
  - In Simplified this is allowed; the stiffness rule binds only LOADCALC.
- **Hand check:** two spans give 2,250 / 7,500 / 2,250 N from all of frame, three-moment and the textbook.
- **Done when:**
  - BM-01 shows all three methods and balances;
  - the two-span case is a sample in `sampleRegistry` with a compare function.
- **Needs the owner:** nothing to start.

### Step 3: Thermal expansion table into LOADCALC, as a proposal (S, LOADCALC)

- **Do:**
  - Build a CSV from Simplified's `expansion_coefficients.json` (CS and austenitic SS, in mm/m or /°C from 21 °C), in the format LOADCALC's Calculation Defaults card accepts.
  - Write a **1885S before/after table**: thermal growth, movement friction, guide and push bounds, per support.
  - Expected: about +11% at 309 °C. Vertical loads should not change.
  - The CSV goes in only through the owner's approval in the card. Pinned results do not change unless approved.
- **Done when:** the CSV and the before/after table are in a LOADCALC PR, and the pinned results are unchanged.
- **Needs the owner:** the table source and SA825 values (question 2), and a yes before any pinned number moves.
- **Done (2026-12-06, reallakshman19/LOADCALC PR #14):**
  - the proposal CSV covers CSS and SS316L; SA825 is left blank;
  - the 1885S what-if at 309 °C gives movement and guide loads +11 %, with friction and vertical loads unchanged;
  - fixed the CSV reader, which refused Excel files (it did not strip the byte-order mark);
  - nothing is used until the owner approves the table in the card.

### Step 4: Frame-solver reference file for LOADCALC's Accuracy step (M, both repos)

- **Do:**
  - Run 1885S through Simplified's frame solver, locally only. 1885S stays out of the public Simplified repo.
  - Write the reactions in LOADCALC's Accuracy CSV format: tag or node, case, FX/FY/FZ in N, X/Y/Z in mm.
  - Load the file into LOADCALC step 9.
  - Report the per-support difference against the 10% target, and which supports miss and why.
  - The solve runs only in Simplified; LOADCALC just reads the file.
- **Done when:** LOADCALC's Accuracy step shows 1885S against the reference, with a short report of misses.
- **Needs the owner:** confirmation that running 1885S locally through Simplified is fine.
- **Done (2026-12-06, reallakshman19/LOADCALC PR #15 and reallakshman19/Simplified_Analysis PR #10):**
  - LOADCALC exports the sample model with the Run's own masses, and `scripts/frame-reference-from-model.mjs` solves it here (rests lift off);
  - result: 19 of 31 supports within 10 % (EMPTY), 18 of 31 (OPE, HYD);
  - the misses are near branch-offs, risers and line ends, and in the middle of line S8811951;
  - report: LOADCALC `docs/frame-reference-1885s.md`.

### Step 5: Guide lateral force as a range (A3) (M)

- **Do:**
  - Port LOADCALC's `support-guide-lateral-loads.js` idea into Simplified's 2D Solver: show 3EIΔ/L³ (lower) to 12EIΔ/L³ (upper), labelled SCREENING, instead of one 3EI number.
  - Keep the old single value visible beside the range, since no method is dropped.
- **Hand check:**
  - 6" Sch 40, L = 6 m, Δ = 25 mm, E = 203 GPa, I = 1.171×10⁻⁵ m⁴;
  - 3EIΔ/L³ = 825 N;
  - 12EIΔ/L³ = 3,302 N.
- **Done when:** the 2D Solver shows the range with both formulas, and the test pins the hand values.
- **Needs the owner:** question 5 (keep the range, or pick one formula).
- **Done (2026-12-06, reallakshman19/Simplified_Analysis PR #11):**
  - the 2D Solver shows a "Range 3EI–12EI (SCREENING)" column beside the unchanged Force;
  - U-loop rows get no range;
  - the test pins 825 N to 3,302 N;
  - the browser validation now finds table columns by header;
  - **the owner chose to keep the range (question 5).**

**After these steps:**
- the three-moment hand-method view (span by span, for a trainee to follow);
- a second LOADCALC model from the BM set (B3);
- plain-word issues in place of codes (A5);
- the support load schedule export (A6).
