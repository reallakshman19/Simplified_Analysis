# Handover: 3D Calc in Simplified, 2026-12-17

For the owner and the next agent. This replaces `HANDOVER_3D_CALC_2026-12-11.md`.

---

## 1. Where things stand

| Item | State |
|---|---|
| #49 B31.3 code stress (Load cases, PCD) as a Stress method | Merged |
| #51 HR13 UI (PCD beam-element FEA workflow, new 3D Calc shell) | Shows "merged" on GitHub, but it went into `calc3d/stress-code-pcd`, not `main`. Re-landed by #76. |
| #53 WT-01 (input receipt, project frame, Support Mapper, member temperatures, friction multipliers), BM3 | Merged |
| **#76 Re-land #51 on main** | **Merged 2026-12-17**, merge commit 705d4c1. certify SUCCESS on head 726004d. `main` now has #49 + #51 + #53. |
| **#77 Results drawer keeps its case and code category across Save/Open** (task 1) | **Merged 2026-12-17**, ac39af0 |
| **#78 Start download 61% smaller** (task 2): sample panel and 3D Calc load on first use | **Merged 2026-12-17**, 86ac342. First load 3,581 → 1,404 kB (gzip 851 → 400 kB). `tests/start-chunk.test.js` guards it. |
| **#79 Delete unused `ResultsPanel.jsx` and `SupportResults.jsx`** (task 3) | **Merged 2026-12-17**, d6a5241. The drawer is the only results view. |
| Spec `SPEC_3D_CALC_PROTOTYPE_2026-12-11.md` + these handovers | Branch `docs/3d-calc-prototype-spec` (worktree `wt-spec`), docs PR. |
| LOADCALC | Not touched. Never commit its `.claude/launch.json`. |

### What #76 did
- It merged current `main` (c3dfa10) into #51's branch, so 28 conflicted files keep both sides. No calculation method was dropped.
- **UI:** #51's shell, with main's features moved in:
  - Error Check, RunFeedback, temperature basis;
  - BM3/ACCDB panels, Support Mapper;
  - large-model meshes, source restraint glyphs.
- **Results:** the results drawer is the only results area (owner, 2026-12-17). Main's old `ResultsPanel.jsx` was deleted later by #79.
- **Run loop:** #51's view-run inside main's run loop (receipt, invalidation, previewOnly, manual Run). The run fills both `supportLoads` and `viewSupportLoads`.
- **Spring preload:** main's `spring_preload_N`; the old `springPreload_N` is still read. The preload is added once.
- **Two app fixes:**
  - a legacy preview clears the run receipt;
  - non-project samples reset the project frame to Z-up.
- **Numbers:** 108 cases (9 samples × 6 support-load methods × 2 stress methods) on main and on the merge: **0 values changed**.

### The spec is now mostly done
#51 delivered:
- spec Part A (WP1–WP8c: camera rig, box tools, elbow arcs, support symbols, model browser, hover tips, legend and per-case results, undo, support tool, model check);
- most of §6 (H1–H7 results drawer, support schedule, summary, status bar, picture, spring aid, thermal growth; M1–M10).

Use the spec as history, not as a to-do list.

---

## 2. Environment

### Repos
| What | Where | Rule |
|---|---|---|
| Simplified (work repo) | `D:\Simplified_Analysis`, reallakshman19/Simplified_Analysis | One PR per change. Merge on the owner's yes after certify. |
| LOADCALC | `D:\CodeE\LOADCALC` | Untouched |
| PCD upstream clone | `D:\CodeE\_cache\pcd-u1` | Fixes go upstream first. Never touch `D:\Code-G\pipedata`. |
| GLB-PCF-2.5-Editor (the owner's) | `D:\CodeE\GLB-PCF-2.5-Editor` | Its own PR #76 (E-53) is a different repo from Simplified #76 |
| LAFEA, `D:\CodeE\_cache\glb-pcf` | — | Read-only |

### Worktrees of `D:\Simplified_Analysis`
| Worktree | Branch / commit | Keep? |
|---|---|---|
| `wt-spec` | `docs/3d-calc-prototype-spec` | Until the docs PR merges |
| `wt-preview` | detached at 3bfb959 (old) | Serves the 5183 preview. Move it to `main` to see today's app: `git -C D:/CodeE/_cache/tmp/wt-preview checkout --detach origin/main` |
| `wt-wt01` | detached | WT-01 walkthrough work; see `D:\CodeE\_cache\tmp\wt01\CHECKPOINT.md` |
| `wt-stress`, `wt-ui`, `wt-uxml`, `wt-modal` | older branches | Check for work not on `main`, then remove on the owner's yes |

`wt-reland51`, `wt-keepview`, `wt-chunk` and `wt-rpanel` were removed on 2026-12-17 after their PRs merged. New worktrees: link `node_modules` as a junction to `D:\Simplified_Analysis\node_modules`, and unlink the junction before removing the worktree.

### Commands
- **Env:** `export npm_config_cache=D:/CodeE/_cache/npm TMP=D:/CodeE/_cache/tmp TEMP=D:/CodeE/_cache/tmp`.
- **Line endings:** working-copy files are CRLF. Convert after writing (node one-liner in spec §2.3).
- **Full check:** `npm run check:full`, then `git checkout -- reports/ benchmarks/pilot-samples/pilot-sample-results.json benchmarks/pilot-samples/pilot-sample-results.md`.
- **E2E:**
  - `PLAYWRIGHT_BROWSER_CHANNEL=chromium-headless-shell` and `PLAYWRIGHT_PORT=<5190–5199>`, with `--timeout 180000`;
  - run with `--workers=1`: with 2 workers on this machine, background runs time out;
  - `e2e/v16-pcfx-import-export.spec.js` works only on port 5173.
- **Numbers check:** `D:\CodeE\_cache\tmp\reland51\numbers\numbers.mjs <repoRoot> <out.json>` runs every sample × method through the store in Node. Run it on `main` and on a branch, then diff.

### Owner rules (short)
- **Style:** plain short words. Commit small.
- **Remote work:** push, PR and merge only on a yes. Merge after certify passes, with `--match-head-commit`. No force-push or rebase. Don't poll CI. Name the repo with every PR number.
- **Content:** never drop a calculation method. Any PR that moves numbers carries a before/after table. Vendored code is read-only. No client documents, secrets or personal details.
- **Paths:** cache, temp files and logs go under `D:\CodeE\_cache\`.

---

## 3. Open items (already asked; do not ask again unprompted)
1. **GLB-PCF-2.5-Editor PR #76 (E-53):** its Phase 0 gate fails at `tests/engineering-wt01-e53-uxml-exchange.test.mjs:14` (`delete c.layerId` on a clone). Asked whether to fix, push and merge; not answered.

---

## 4. The three tasks from this handover: all done (2026-12-17)

| Task | PR | Result |
|---|---|---|
| 1. Keep the results choices after Open | #77 | Save/Open keeps the case and code category; a missing category falls back with a note |
| 2. Win back the start download | #78 | First load 3,581 → 1,404 kB; the real cause was the Sample button and the Home tab pulling in samples and all of 3D Calc |
| 3. Unused results panel | #79 | Deleted; every section it showed is in the drawer |

The original task notes follow, for history.

### Task 1 (suggested): keep the results choices after Open
- **What:** opening a project resets the results drawer's code category (for example SUS falls back to EXP). Keep the case and category across Save/Open when they still exist in the new results.
- **Why first:** found while testing #76. An engineer who reopens a file sees a different stress than the one they saved, and nothing says why. It is small, and no number moves.
- **Done when:** `e2e/3d-simplified-mock-models.spec.js` "sustained SIF multiplier … survives Save/Open" passes without re-picking SUS. A unit test covers a category that no longer exists (it falls back, with the drawer's "Requested … unavailable" note).

### Task 2: win back the start download
- **What:** the start chunk is 2,496.77 kB after #76, about 260 kB more than at #49. Lazy-load the HR13 views that are closed at start (floating windows, benchmark dialogs, advanced views).
- **Why:** the slower first run is what the e2e timeouts hit (BM-01 finishes about 10 s after a cold load). A smaller start helps users and CI.
- **Done when:** the build shows the start chunk at or below the #49 size, and the e2e list passes with no new waits.

### Task 3: decide main's unused "3D Calc Results" panel
- **What:** `src/3d-analysis/ResultsPanel.jsx` is no longer rendered (the drawer replaced it). Either remove it with its tests, after checking that the drawer shows every result it showed, or keep it on purpose with a note.
- **Why:** dead UI code drifts and confuses the next agent. This needs the owner's choice; it is UI only, not a calculation method.
- **Done when:** the owner has chosen. If removing: a table showing each panel result next to where the drawer shows it, then the removal PR.
