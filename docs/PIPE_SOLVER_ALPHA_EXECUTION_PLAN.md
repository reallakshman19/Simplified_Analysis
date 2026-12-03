# Pipe Solver screening alpha execution plan

## Objective and starting point

Deliver a reproducible screening workflow from project input through calculation, report export, and reopening. The initial scope is the existing Pipe Solver 2D L, Z, and U-loop paths, supported two-anchor 3D routes, and standalone and nested rack loops. Alpha claims are limited to documented screening cases. The approval decision belongs to the owner.

The branch is `fix/pipe-solver-validation-20261129`. At planning time its committed base was `b93a32a3170dcf1d2a4da9d28c5bdbe52d364ef2`, with local changes in shared settings, route classification, reporting, and solvers. The two local Node suites passed 41 tests. The saved simulated record shows 36 browser cases and 18 numerical comparisons for locally modified source. Treat each as evidence for its tested inputs and revision. Refresh status at the start of Phase 0. See the [existing validation plan](PIPE_SOLVER_VALIDATION_PLAN.md) and [saved matrix](../reports/pipe-solver-validation.md).

## Instructions for the implementing agent

1. Work on the assigned phase and record its starting SHA, worktree path, and relevant local edits. Only one writer may edit the same files at a time.
2. Read the phase's files and acceptance checks first. Follow an actual UI call to the engine before changing its behavior. Preserve math, expected fixtures, units, and saved data that the phase leaves outside its scope.
3. Reproduce the failure first for a repair. Add or update the named regression, make the smallest change, and run the phase checks. If the failure comes from setup, fix the setup and rerun the same test.
4. Stop the affected work if a required input is missing, the authorized code is being edited elsewhere, or meeting the acceptance check requires changing an unapproved formula, dataset, or workflow. Report the exact blocker and continue any independent checks within the assigned phase.
5. At handoff record the phase, tested SHA and worktree state, files changed, exact commands and exit codes, observed versus expected results, and evidence paths. Use **PASS**, **FAIL**, or **NOT RUN** per check. Finish with one executable next action. A plan, test result, or completed phase supplies no authority to push a commit, change a PR, merge, or deploy.

Use this first assignment when handing the work off.

> Execute Phase 0 only in `D:\CodeF\Simpl.Analysis`. Preserve all local edits. Record the baseline SHA, candidate diff, two Node test results, and any scope overlap that needs an owner decision. Return the evidence and the first action for Phase 1.

## Phase 0 — Identify the candidate and establish the baseline

**Work allowed:** inspect and run checks. First record the local diff and intended candidate. The existing checkout holds substantial uncommitted work. Keep the current tree intact and use a separate checkout when a clean baseline is needed. Capture command outputs before deciding which staged work belongs to the candidate.

Run these from the repository root. Use `npm.cmd` in PowerShell and `npm` on Linux.

```powershell
git status --short --branch
git rev-parse HEAD
git diff --stat
git diff --check
node --test tests/functional-workflows.test.js tests/pipe-solver-gaps.test.js
```

Once dependencies and the repo-pinned Chromium are available, use the commands in Phase 5 for a fresh baseline. The benchmark runners write tracked report paths. Use an isolated verification checkout or preserve existing evidence before running them in the shared checkout.

**Exit check:** provide the identity of the baseline, the files or diff included in the proposed alpha candidate, and the pass/fail result of the two Node suites. Record any failures from the subsequent full baseline separately. Where ownership or intent of overlapping changes is unclear, identify the exact paths for the owner.

## Phase 1 — Pin the screening paths and their labels

**Inputs:** [Pipe Solver navigation](../src/calc-extended/components/CalcExtendedTab.jsx), [2D run handler](../src/calc-extended/components/Bundle2DSolverView.jsx), [3D run handler](../src/calc-extended/components/DashboardView.jsx), and [rack solver](../src/core/solvers/piperack/solvePipeRack.js).

1. Trace five user actions from the UI through the executed function and report payload. Use manual 2D, imported 2D, 3D, standalone rack, and nested rack. Record the supported input source, geometry restrictions, required confirmation and units, method ID, and governing verdict for each.
2. Use the existing tab entry points for the first alpha. The shape-specific 2D functions and branch routing can be separate integration work. The 2D tab currently calls `runExtendedSolver` for regular screening, and the branch router is called by the separate 3D Analysis store.
3. Check that the result and export identify the method actually used and describe the result as screening. If a label is misleading, repair the affected tab or report label and add a browser assertion through the normal Run path.

**Exit check:** the phase record names each enabled path and its engine. Both selectable methodologies are correctly identified in the UI and report. Unsupported geometry gets an actionable diagnostic or an unavailable control, with no usable result shown for the rejected input.

## Phase 2 — Fix flange qualification

**Inputs and allowed changes:** [shared solver](../src/calc-extended/solver/ExtendedSolver.js), [flange ratings](../src/calc-extended/db/flange_ratings.json) and [gasket dimensions](../src/calc-extended/db/gasket_dimensions.json) as data references, and focused tests in [Node workflows](../tests/functional-workflows.test.js) and [browser workflows](../e2e/functional-workflows.spec.js). Use the existing Diagnostics and Reports plumbing. Limit UI adjustments to displaying the flange basis or its diagnostic.

1. Reproduce the stainless-steel L-bend with otherwise valid inputs and explicit zero vendor nozzle loads. Record the current overall status, flange status, and resolved pressure rating.
2. Resolve the rating against the selected material's explicit flange group and class. The JSON uses `material_group`. Resolve gasket dimensions by the exact NPS and class. For an applicable flange check, reject an unavailable group, class, gasket, or temperature outside the supported rating range with a structured reason. Keep the other engine checks and existing formulas intact.
3. Record the material group, class, lookup temperature, rating, and gasket basis for a supported check. Make missing-data diagnostics visible in the result and report. Ensure an unqualified flange prevents an overall `PASSED` result. Preserve existing precedence when another governing check fails.
4. Keep the 2D placeholder vessel and pipe-only screening paths working. Verify how callers express flange applicability before implementing the guard. If the current payload cannot express applicability without guessing, record the affected calls and agree on an explicit field before changing their semantics.

**Exit checks:**

- [ ] Carbon steel with NPS 8, Class 300, and 300 °F resolves to the existing local-table value of 655 psi and the tabulated gasket. This is a lookup regression against the repository table.
- [ ] Unsupported stainless steel, missing gasket or class, and temperature outside the flange table each produce a reason and `NOT_QUALIFIED` for the flange. Rating and capacity are absent where their basis is missing.
- [ ] The unsupported case reaches Reports with the same diagnostic and no favourable overall verdict. Ordinary no-vessel screening and the existing pressure failure case still pass their regressions.
- [ ] The focused Node checks and 36-case browser matrix pass. Leave new engineering tables and formula changes for a separate assignment if needed.

## Phase 3 — Save and reopen one project

**Implementation choice:** use an explicit versioned local file through Save Project and Open Project in the Pipe Solver tab. Start from [tab controls](../src/calc-extended/components/CalcExtendedTab.jsx), [extended solver store](../src/calc-extended/store/useExtendedStore.js), [workspace store](../src/calc-extended/store/useRvmWorkspaceStore.js), [rack snapshot actions](../src/piperack/store/usePipeRackStore.js), and [report state](../src/store/appStore.js). Give the project codec one focused module and reuse existing export and validation functions where they fit.

1. Define the serialized fields for each enabled path. Include source geometry and units, selected route, anchors or rack supports where applicable, confirmed input values, method, effective project settings, and the saved report revision with its calculation identity and provenance. Share the field list with the round-trip test.
2. Save project inputs and immutable report evidence. Preserve the original revision ID, run ID, and input hash where present. When a mock is active, require a return to the project before saving so the saved file carries the project input basis. On reopen, show restored reports as history and require an explicit Run for a fresh result and further review or issue.
3. Parse and validate the entire file before applying any state. Check the schema version, required values, IDs, and references across the stores. Verify that an invalid import leaves the open project, settings, and reports intact. Keep the RVM workspace package and existing rack file formats usable through their original controls.
4. Verify through real browser controls. Save a populated project, open a clean browser context, reopen the file, compare the fields and saved revision, rerun, and edit one governing input. Confirm that the current result becomes stale and the saved revision stays intact. Repeat the payload round trip for each enabled project variant.

**Exit checks:** valid projects reopen through the UI with matching input values, units, method, and revision identity. A malformed file or unknown version leaves the current project intact and shows a reason. Tests cover mock handling, a governing edit, and a successful rerun.

## Phase 4 — Complete the project pilot

1. Obtain an authorized sanitized project and independently checked reference for each advertised workflow. Record which source format, route, and reference calculation are paired. Keep private source files in their approved location.
2. Before viewing the solver output, record the comparison fields, units and sign conventions, expected values, and agreed absolute or relative tolerances. Select governing data that apply to the workflow, such as stress, reaction force, rack required leg and spacing, or nozzle and flange verdict.
3. Through the normal UI, import, confirm inputs, run, export a screening report, and save and reopen the project. Record the candidate SHA, file digest or authorized identifier, method, input basis, expected value, actual value, and outcome. Confirm that an edited input invalidates the previous result.
4. If a comparison fails, retain the evidence and route it to the smallest relevant phase. If a required reference is missing, record **NOT RUN** for that workflow. Qualification covers workflows with accepted pilot evidence.

**Exit check:** one representative real project per advertised workflow completes the full path and meets the agreed comparisons. Simulated benchmarks remain part of the regression suite.

## Phase 5 — Run release checks on the selected commit

**Allowed changes:** [package scripts](../package.json), the [release certification workflow](../.github/workflows/release-candidate.yml), and associated check documentation or test files needed for this phase. Include `tests/pipe-solver-gaps.test.js` in `check:workflows` so its checks reach the normal full-check and build path.

1. In a clean checkout of the candidate, run the commands below. Record the actual checkout SHA, Node and Chromium versions, and whether the run used the PR head, a GitHub-generated merge commit, or the final release commit.
2. Run `benchmark:tabs` in release CI after installing Chromium. It already executes the live Pipe Solver matrix through the tab runner. Keep the Pipe Solver JSON and Markdown, tab and engineering reports, and available failure diagnostics as CI artifacts on both success and failure. Record the source SHA and digest with the artifacts. Preserve the runner's failure exit status.
3. Check required counts and scan all rejection cases. The current minimum is 24 primary cases, 12 regressions, 18 numerical comparisons, nine qualified tabs, and 37 engineering benchmark passes. For the release claim, require the tests to pass on the exact commit being released.

```powershell
npm.cmd ci
npm.cmd run browser:install
npm.cmd run benchmark:tabs
npm.cmd run check:full
npm.cmd run check:e2e -- e2e/functional-workflows.spec.js e2e/simplified-nine-tab-qualification.spec.js e2e/v13-report-export-checker.spec.js e2e/v9-calc-extended-report.spec.js e2e/v16-pcfx-import-export.spec.js --project=chromium --workers=1 --retries=0
npm.cmd run build
```

Run `npm run benchmark:pipe-solver` directly when isolating a matrix failure. After any repair, rerun the affected phase check and the release commands against the updated candidate.

**Exit check:** all required cases and the build pass, with fresh evidence recorded against the released commit. The owner approves the alpha scope and release action. If merge is approved, verify the resulting `main` certification and GitHub Pages deployment separately.

