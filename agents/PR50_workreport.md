# PR50 — Sketcher professional drafting and ASIM benchmark

## 0. PR Mission Control
| Field | Current value |
|---|---|
| Mission | Professional 2D/3D piping drafting and large model editing |
| Owner task | Improve Sketcher as planned, benchmark at each stage |
| PR | #50 draft, open; no merge approved |
| Branch | feat/sketcher-professional-asim |
| Base | 301dc274fd44a316eb3d3ca05b95cf0b70e064aa |
| Production HEAD | a7d9ef20aa1601367834788c2c2c683c9b27d98b |
| Stage | SK01-R production repair + SK02 coordinate foundation; validation pending |
| Last completed | Full ASIM source audit, 10 viewport fit calculations, 7 clipping cases |
| Engineering status | Previous ASIM browser tests 0/2 (180 s timeout); repaired candidate not yet validated |
| Exact next action | Run candidate CI; profile ASIM timings and complete typed drafting / import |

Handover in 60 seconds: Five view modes, viewport-size fit, orbit mode, explicit box select, context actions and model-relative grid/plane implemented. Original SketcherTab 1073 lines separated into tab, toolbar and scene. Existing oversized store remains legacy debt. ASIM source 4,608 records/276 branches/12,842 coordinate observations. Math tests executed using actual fixture; real-source projection Chromium scenario added, not yet run. Highest risk: performance/render correctness on full fixture, and source-preserving staged importer. No solver changes.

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
| Typed drafting and live XYZ HUD | P0 | NOT_STARTED | SK02 | Plan R02 |
| Direct UXML/staged import | P0 | NOT_STARTED | SK03 | ASIM fixture |
| Catalogue integration | P0 | NOT_STARTED | SK04 | Existing PCD API |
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
