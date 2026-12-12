# PR50 — Sketcher professional drafting and ASIM benchmark

## 0. PR Mission Control
| Field | Current value |
|---|---|
| Mission | Professional 2D/3D piping drafting and large model editing |
| Owner task | Improve Sketcher as planned, benchmark at each stage |
| PR | #50 draft, open; no merge approved |
| Branch | feat/sketcher-professional-asim |
| Base | 301dc274fd44a316eb3d3ca05b95cf0b70e064aa |
| Production HEAD | Preview robustness checkpoint (parent 6e9080b6c40cee37e3c6e105e1109e50d6a8f480) |
| Stage | SK01-R4–SK05-C grouped production continuation, partial |
| Last completed | Parent 72acf80 CI: 57/57 release E2E, 32/32 targeted math/import, 4/4 targeted E2E |
| Engineering status | Indexed raycast, group rotation, staged worker, catalogue provenance and persistence implemented; integrated validation pending |
| Exact next action | Inspect candidate CI, test preview, improve origin-relative rendering and rerouting |

Handover in 60 seconds: parent a4a15fef sparse edit helpers passed 7 targeted V8 source checks on ASIM (100 edits, 100 undo, 100 redo, 198 incident slots vs 314600 full rebuild). New checkpoint implements spatial instance AABB picking with native triangle narrow phase, selected-only label lookup, rotation with explicit pivot, cancellable worker staged import, source support/reference inventory, raw catalogue dimensions/facing and flange disk visualization, and native sketch temperature/plane persistence. Full actual-browser and solver validation remains pending. No merge.

## 1. Mission and engineering intent
Provide a professional editable 3D and orthographic model without creating independent geometry or altering analysis methods. Use true source data, no mock substitutions. Missing engineering data should remain visible as warnings. Preserve existing PCFX and analysis transfer, and avoid a parallel catalogue. PR49 is independent (one commit ahead of main, no Sketcher files changed). Non-goals: solver rewrite, qualification infrastructure, cosmetic-only patch, merge without owner approval.

## 2. Mission status
| Item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| Viewport and navigation | P0 | IMPLEMENTED | SK01 | SketchViewportCamera, viewportMath |
| Box and crossing selection | P0 | IMPLEMENTED | SK01 | MarqueeSelection, 7 clipping tests |
| Viewport fit calculations | P0 | VALIDATED | SK01 | 10/10 cases, 12,842 ASIM points |
| Large coordinate grid and plane | P0 | IMPLEMENTED | SK01 | useWorkingPlaneExtent |
| Context actions and status HUD | P0 | IMPLEMENTED | SK01 | SketcherTab |
| Chromium operational baseline | P0 | IN_PROGRESS | SK01 | e2e/sketcher-asim-viewport.spec.js |
| Typed drafting and live XYZ HUD | P0 | VALIDATED | SK02 | Parent targeted browser suite 4/4 |
| Direct UXML/staged import | P0 | IMPLEMENTED | SK03 | Parent ASIM/UXML browser tests passed; topology unresolved |
| Catalogue integration | P0 | IMPLEMENTED | SK04 | Exact lookup path; broader physical coverage pending |
| Component rendering and engineering transfer | P0 | NOT_STARTED | SK05 | Plan R02 |

## 3. Engineering item register
| ID | Type | Priority | Status | Summary | PR? |
|---|---|---|---|---|---|
| ISS-001 | defect | P0 | IMPLEMENTED | Canvas fit used window dimensions and refitted on node edits | yes |
| ISS-002 | defect | P0 | IMPLEMENTED | Main 3D view absent | yes |
| ISS-003 | defect | P0 | IMPLEMENTED | Crossing selection missed long segments, orbit conflict | yes |
| ISS-004 | defect | P0 | NOT_STARTED | UXML/staged import not exposed | later |
| ISS-005 | defect | P0 | NOT_STARTED | Hardcoded catalogue | later |
| ISS-006 | defect | P0 | IMPLEMENTED | Origin-centered drafting plane excludes ASIM coordinates | yes |
| RISK-001 | risk | P0 | ACCEPTED | ASIM input has incomplete/physically inconsistent properties; retain raw provenance | yes |
| RISK-002 | risk | P0 | INVESTIGATING | Previous ASIM CI timed out at both resolutions; candidate runtime pending | yes |
| DEC-001 | decision | P0 | ACCEPTED | Independent feature branch, reuse existing engineering code | yes |
| DEBT-001 | debt | P1 | ACCEPTED | Existing 1,021-line SketcherStore remains; split when staged import/history are implemented | later |

## 4. Validation and falsifiers
Recorded real source fixture blob 13442af26a1415b70849f5daaca1766a38ac355c. Ten fit cases (5 view modes x 2 canvas sizes) passed with source coordinates inside NDC bounds. Seven segment/rectangle cases passed. These are isolated math, not browser timings or proof of full imported geometry. Browser real-source projection tests added for two resolutions, with viewport load and view timing, orbit, box selection and geometry invariance. The production staged importer is not yet implemented. Do not claim 7 mandatory end-to-end falsifiers passed. Advisory CI results only; no additional release gate.

## 5. Next five tasks
1. SK01-R: real Chromium execution and runtime corrections; 2 resolutions, capture load/view times and screenshots.
2. SK02: live XYZ/length/angle HUD, typed coordinates, drafting constraints, 20 interactions.
3. SK03: direct UXML + staged JSON, 4,608 source records and 276 branches accounted for.
4. SK04: existing PCD catalogue exact record lookup, 30 selections across >=5 families.
5. SK05: shared component representations, persistence and analysis transfer; 7 full falsifiers and ASIM operational measurements.
Rationale: viewport foundation first, not a mock or separate benchmark UI; real import then allows complete operational benchmarking. No merge.

## SK01-R / SK02 implementation — 12 Dec 2026
Prior CI run 48919665030: existing 57 browser tests passed, ASIM 0/2 at 180 s mouse.move. Failure was advisory. Candidate replaces per-entity React geometry with instanced node/pipe batches and stable instance-to-ID mapping; orbit/marquee disable picking and use demand rendering. Physical pipe OD used when known; missing OD uses explicitly schematic display radius derived from configurable grid size (not engineering data). Full-length pipe rendering avoids disappearing short spans; fitting symbols remain schematic. Shared drafting resolver makes preview/commit obey identical constraints; live XYZ/delta/length/XY azimuth HUD added. Typed XYZ parser added, UI command and transactional undo still next. New coordinate math tests and nonempty selection assertion added. No browser success claimed, no merge. Remaining: actual performance profiling, exact component ports, clipping selection, full source import and engineering transfer. All 5 critical + 2 general end-to-end falsifiers remain unproven.

## Grouped continuation SK01-R2 / SK02-B / SK03 / SK04 / SK05-A
Implemented typed XYZ and signed axis length, one transaction per pipe leg, adjustable existing drafting bore, native managed-stage import with branch-scoped exact joins and full record custody, existing UXML canonical importer reuse with source text retained, explicit PipeComponentData lookup and attachment to selected segment. Source records/branches persist in sketch JSON and undo history. Nested pipe OD read in batched renderer. Added real fixture tests and Chromium screenshot attachments for five views and typed route/UXML/catalogue and actual staged import. Previous CI 48924345237 was still in progress at start; no browser pass claimed. Cross-branch HREF/TREF linking, actual restraints, source support mapping, physical component insertion and analysis-transfer fidelity remain outstanding. Catalogue attachment is metadata only, not automatic physical insertion. Existing legacy store remains oversized. No new release gate, no merge. Next: inspect both CI logs/screenshots; benchmark 100 mixed actions; resolve branch link/port/constraint semantics; validate >=30 real catalogue lookups and 10 physical families; prove roundtrip and analysis transfer.

## SK01-R3 / SK02-C / SK03-B / SK04-B / SK05-B
# Sketcher V2 — concept and handoff
Mission: professional piping drafting and editing with one engineering entity graph, not independent display/solver models. Owner requested next five and onboard-ir preparation. Base 301dc274; current batch based on 8c1f47f9c142349bbcfc2fdda35431836a09bf27. Previous CI 48924345237 projection 2/2 and 57/57 release E2E, latest CI 48925189228 3/4 targeted browser workflows and 30/30 math; full staged import passed, typed workflow intercepted by toolbar. Source benchmark ASIM-1835: {"branches":276,"records":4608,"represented":4608,"unrepresented":0,"exactLinks":164,"unresolvedLinks":256,"nodes":3955,"segments":3146,"diagnostics":2101,"allEndpoints":true,"supportTypes":565}. New implementation: explicit reference plus exact-port branch linking, unresolved links retained; source support types recorded without guessed restraint; homogeneous clipping; raw source reference reused in history; exact inline flange/valve length on matching pipe with explicit position; typed workflow focus fix. Physical body geometry remains schematic, real 30 catalogue lookups and full engineering transfer not proved. No merge. Next: stress 100 mixed operations and frame/input timings, 20 precision interactions, unresolved links/physical support interpretation, >=30 real catalogue cases and physical components, 10 families/58 roundtrip and solver transfer cases. IR stage 1 must precede Stage 2 disclosure; producer is not independent reviewer. Source data retained, no mocks or release gates.


## SK01-R4 + SK02-D — owner-reconciled checkpoint
Parent 72acf80 (CI 48926397763) 4/4 targeted browser, 32/32 targeted math/import, 57/57 release browser; 45.1s suite duration is not model latency. New register: ISS-007 node edits copy full history; ISS-008 instance transforms all rebuilt on local node move; ISS-009 topology edits bypass history; IMP-001 selected-group translation with visible boundary warning; IMP-002 toolbar whole-store subscription. Implemented in this checkpoint, awaiting CI. Legacy topology/import snapshots intentionally retained pending wider mutation audit. Bounds conservatively expand for dirty slots; structural changes rebuild. Spatial picking/chunking, origin-relative rendering, label LOD, store-wide transactions/retention, rotation/reroute, model tree, worker import, topology/support semantics and analysis transfer remain. 1,331 support records vs 565 supportTypes requires count definition. Seven full falsifiers NOT_RUN on new candidate; tests use actual ASIM source. No merge or new gate.

Next five: SK01-R4 finish spatial picking and profile 100 ops/5 views/2 resolutions; SK02-D 20 precision cases/20 group edits/100 undo-redo; SK03-C worker import, 4608 records/276 branches/256 refs and supports; SK04-C >=30 catalogue queries/5 families and physical bodies; SK05-C 10 families/58 round-trip and edited-model solver comparison.


## Grouped continuation SK01-R4 / SK02-D / SK03-C / SK04-C / SK05-C
ISS-010 full instanced raycast: implemented refittable AABB hierarchy and native triangle raycast, stable instance IDs; degenerate instances excluded. IMP-003 selected-only annotation lookup and skip non-fitting direction calculations. IMP-004 rotation with explicit world-axis and pivot, sparse history and boundary/directional restraint warning. IMP-005 staged JSON worker parse/adapter, cancel and stale graph detection; UXML remains current path. IMP-006 support and reference inventory by status; no proximity joins or guessed restraint. IMP-007 catalogue raw row provenance and explicit facing; flange disk visual uses verified flange OD only, not a complete WN hub or valve body. ISS-011 native JSON omitted design temperature and import history settings: preserve temperature and reversible settings. Missing original source dimension remains missing. All five scopes advanced, not complete. Remaining: native/browser timing & picking parity, origin rebasing, model tree/isolate, bounded history, reroute, unresolved topology/physical support semantics, broader actual catalogue coverage and full solver round-trip. Prior a4a15fef CI in progress when starting; exact new CI must be inspected. Seven integrated falsifiers not claimed passed. No merge.

SK04-C source-backed continuation: existing PCD normalized flange catalog lazy-loaded (276 RF-source file rows, 265 RTJ rows), exact subtype/NPS/rating/facing, fractional NPS support, unique READY rows and original provenance. Blind flange lookup exposed as metadata only, no inline placement. No synthetic dimensions or new database. Native ray parity test and 30 actual flange lookup test added; integrated validation pending. Parent a4a15fef CI 48929647250 log confirmed 57/57 release browser, 33/33 targeted math/import, 4/4 targeted browser (40.3s), build success. Actual source audit of 606478d: 1331 support records, 953 typed, 378 untyped, all geometrically represented; links 164 exact, 228 coordinate-or-port mismatch, 28 unresolved. 100 ray probes/20 refits/20 rotations source-level passed; native exact ray parity and solver checks not yet executed. Physical WN hub remains unmodeled; disk-only length explicitly shown. Need extend actual catalogue to other families; no merge.

SK04-C physical WN correction: source audit found `wnLengthMm` distinct from disk thickness. Actual normalized catalogue lookup returns 489 unique READY matches (484 WN/BLIND selectable; 5 SO not exposed), 52 non-READY or non-unique not silently substituted. Use source-backed full WN length, explicit face start/end, envelope based on actual OD/disk thickness/hub OD/weld OD, split lengths sum to original. Render solid external lathe envelope only, no bore/bolt holes/raised face geometry. Display mismatch orange rather than stretch body; legacy disk-only rows still explicitly identified. New source test 4in CL300 RF length84/thickness30.2/OD255/hub146/weld114.3. Source counts verified; native integrated validation pending. No merge.


## Owner-reconciled SK01-R4 workspace checkpoint
Parent b883ff6 CI 48930981926 certify succeeded. Owner endorsed UI/large model priorities. IMP-008: live branch explorer, paginated search, branch selection, isolate and restore; renderer, annotation, camera fit and marquee share scope, full graph retained. IMP-009: separate workspace commands/model tree and collapsible inspector, explicit undo/redo. Branch selection feeds existing group commands. New real ASIM 276-branch integrity test and browser branch select/isolate/restore workflow; awaiting execution. Remaining: transient navigation gestures, origin rebasing, render profiling 10k/25k, connected preview/constraints/reroute, history retention, remaining topology/catalogue/transfer. No mock data, new gate or merge. All five critical and two general complete falsifiers remain pending.


## SK01-R4–SK05-C grouped continuation
Parent ad6a849f CI 48934497638 was in progress at start. IMP-010 branch scope cache by immutable graph identity and automatic exit isolation for drafting; context Show properties opens inspector. IMP-011 nonmutating group transform line preview, affected/boundary spans, rigid length and support warnings, exact atomic commit and stale preview rejection. IMP-012 per-branch unresolved source reference inspection. ISS-012 catalogue split ports retain derived branch provenance. ISS-013 canonical straight PIPE/TUBE length derived from edited endpoints; rigid component nominal dimensions unchanged. Actual ASIM source-level 20 branch translation/undo/stale-preview checks added, browser preview/commit/undo scenario added. Native browser and integrated five critical/two general falsifiers not yet run on this checkpoint. No guessed joins/restraints, warning not gate, no merge. Remaining origin-relative rendering, transient navigation, 100 mixed ops/5 views/2 resolutions/10k/25k, graphical reroute & retention, 256 refs and 1331 supports, >=5 catalogue families/30 lookups, 10 families/58 transfer cases. Existing oversized store debt retained, new modules small.

Source execution on exact 6e9080b6: actual ASIM data, 20 group translations and 20 rotations checked against explicit coordinate formulas, 40 immediate undo/redo, 80 stale-preview rejections, 20 scoped cache identity checks, 100 sequential edits/undo/redo, original graph invariant. 18 rigid boundary length-change events, 116 support-location movement events (not unique records). Canonical straight-pipe 500 mm vs stale 100 mm, rigid 84 mm unchanged. V8 harness lacked native structuredClone; used recursive clone for plain JSON graph data only; no production substitute. Parent ad6a849f certify job success verified; current CI 48935748220 pending at check. Full browser and engineering integrated falsifiers not demonstrated. Fix undefined-source index cache miss and Escape cancellation.


## Owner-approved five-scope continuation — indexed connected editing
Parent 2052ea16 CI 48935903686 logs verify 42/42 targeted tests, 4/4 targeted Chromium, 57/57 release E2E. IMP-013 transient hold-Space orbit in 3D without resetting active drafting; history entry limit UI and native drafting preferences, indexed affected-segment lookup and optional rigid-port closure; mismatch target evidence and catalogue source dimensions exposed; canonical roundtrip retains rigid segment length. Added real ASIM 100 incident/closure checks and history retention test. New CI pending. This is partial progress, not completion: full origin rebasing, physical multi-family geometry, explicit source support direction interpretation, full reroute/gizmos and large-scale browser benchmarks remain. No inferred joins, no fabricated body geometry, no merge. Existing oversized store debt remains.


## Origin-relative and source-physical continuation
Parent 033c0a44; indexed incident results preserve original segment order; history limit applies only on Enter/blur to avoid intermediate digit truncation. GPU instance and transform-ghost positions use mesh-local origins while world engineering coordinates and picking remain unchanged. Source ASIM 90-degree elbows with explicit orthogonal equal tangent ports and OD receive instanced curved external geometry; source frame retained, translated poses supported; nontranslation edits fall back to schematic until control-frame editing is implemented. Source support orientation cardinal/single-angle axes retained with raw node properties, no inferred restraints; node properties expose evidence. Added actual ASIM curve, local-origin, support and raycast tests. Full browser and 10k/25k performance, rerouting/gizmos, five catalogue families and solver transfer remain incomplete. No merge, no added gate, no guessed body or restraint.


## Connected editing completion checkpoint (partial)
Exact parent b34c00b1. Source harness on parent: 4608/4608 records, 276 branches, 3955 nodes, 3146 segments; 255/386 exact physical source elbows, maximum reconstructed endpoint error 0 mm; 1329/1331 support frames with maximum axis dot residual 5.236e-7; 100 indexed/rigid-preserving translations, 100 exact undos, 100 stale-preview rejections, 540 affected span observations; 10k/25k generated topology 100 queries each, 198 incident spans per case, all agreed with independent scan. Local origin double reconstruction error 2.274e-13 mm. Harness used JSON clone only for plain source data because V8 connector lacks structuredClone. New implementation: fixed-port perpendicular offset reroute with four derived nodes and five legs, preview and sparse mixed graph undo/redo; source physical elbow rotation with original provenance preserved; actual Drei axis translation gizmo with preview/apply and optional rigid expansion; history actions extracted from legacy store; physical membership stable on unchanged elbow IDs. Native fitting junctions remain schematic until real dimensions supplied. Added 20 actual ASIM reroute and 20 rotation tests plus browser reroute test. Candidate browser timing/screenshots not yet verified; unresolved connections/restraint interpretation, five catalogue families and full numerical transfer still open. No merge or artificial release gates.


## Professional workspace and integrated operational benchmark
Parent b2e6de8f source execution: 20 real ASIM offset reroutes, 20 rigid elbow rotations, 40 exact graph undo and 40 exact redo, 20 stale reroute rejection, two actual history-action checks; max independent dogleg length residual 1.051e-10 mm and rotated physical endpoint residual 1.868e-14 mm. All 228 mismatches classified: source present/target absent/explicit allowed 71; source absent/target present/explicit allowed 5; source present/target absent/explicit disallowed 148; both absent/disallowed 1; both absent/allowed 3. No speculative joins. Verified prior b34c00b1 CI 48937993674 46/46 targeted source tests, 4/4 Chromium, 57/57 release E2E; previous 033c0a44 44/44, 4/4 and 57/57. New workspace: permanent drafting ribbon, independent commands/model explorer docks, selection editing in contextual inspector, source-backed unknown properties no longer disguised by legacy bore/schedule/wall/material defaults; explicit source types displayed. Fix gizmo without selection and cumulative preview. Native ASIM browser benchmark added 100 actual UI actions across 5 views and 1440x900 / 1920x1080, with screenshot and automation wall-time attachments, not GPU frame latency. Full performance and engineering transfer remain pending. No merge, no artificial gates. Legacy store reduced to 972 lines but further extraction required. Stage1 cold prompt unchanged; Stage2 coordinator and concept updated.
