# Sketcher professional drafting — mission control

Stage 1 — before production changes. Branch feat/sketcher-professional-asim; base 301dc274fd44a316eb3d3ca05b95cf0b70e064aa. PR pending. Owner instruction: improve Sketcher first; ASIM benchmark at each stage. Scope: camera/navigation, 2D/3D drafting, HUD/context/selection, real imports, catalogue and persistence; preserve solver and source provenance. No merge without Approved.

| ID | Item | Status |
|---|---|---|
| ISS-001 | Camera refits during edits; wrong viewport sizing | IN_PROGRESS |
| ISS-002 | Main 3D navigation missing | IN_PROGRESS |
| ISS-003 | Context menu/HUD and selection limitations | INVESTIGATING |
| ISS-004 | Staged JSON and direct UXML import | NOT_STARTED |
| ISS-005 | Hardcoded component catalogue | NOT_STARTED |
| RISK-001 | ASIM has partial/invalid source properties; preserve and warn | ACCEPTED |
| DEC-001 | Independent PR based on main; PR49 solver-only commit does not touch Sketcher | ACCEPTED |

Handover: implement viewport and selection foundation first; stage-by-stage ASIM measurement. No timing claims without browser execution. Next action: extract modular viewport, implement view controls, benchmark.
