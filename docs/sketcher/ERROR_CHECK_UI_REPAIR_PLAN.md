# EF00–EF09: user-driven Error Check and Fix

Scope: Sketcher / 3D Calc Stage 2; no solver-default change. Import is evidence
acquisition, not repair. The immutable original source and editable model are
distinct. An exact source station and identical coordinates identify a node;
a display tolerance is never permission to move or merge a station. Existing
ordinary source holds remain authoritative. A model exported from an edited
projection is a derivative, not a new source certification.

## Interaction contract
Open source → Error Check → click issue → focus entity/port and inspect
original evidence → choose remedy → preview affected coordinates/owners and
before/after counts → explicitly apply selected edits → re-check → undo/redo
as needed. No operation may change the model merely by opening inspection,
scanning, selecting, showing a preview, cancelling, or dismissing a warning.
Refuse stale, conflicting or unsupported repairs. Use existing command
owners rather than introducing a second write path. Every repair must carry
the source record, revision, affected IDs, before/after, evidence basis,
and result of post-edit validation. Never infer missing restraints, section
properties, fitting dimensions, operating properties or source release.

| ID | Work and required verification |
| --- | --- |
| EF00 | Audit Error Check, TopoFix, Bulk Fix and source review entry points. |
| EF01 | Immutable import and exact source reconciliation; retain differing coordinates and render them as inspectable issues; assert original bytes and source IDs unchanged. |
| EF02 | Unified issue inventory with stable identity, native severity, scope, owner, exact entity/field, source evidence, current/stale state, recommended remedy or required inputs. |
| EF03 | TopoFix group colors and terminal symbols, paired-node focus, XYZ residual and ownership; selected candidates only, ghost preview, apply, undo, re-check. Different source station IDs never merge by proximity alone. |
| EF04 | Fitting review: CP/EP, angle/radius/takeout, component owner and affected spans; explicit reviewed placement only; impossible geometry stays unresolved. |
| EF05 | Support/boundary review: original slots and hosts, position, signs, axes, gap, friction, stiffness, spring rate/preload and linked CNodes. Missing authority remains HOLD. |
| EF06 | Engineering table: exact field routing for sections, material, wall, operating cases, mass and loads. Provenance and units, selected batch preview, no guesses. |
| EF07 | Shared repair transaction protocol: revision guard, conflict detection, preview diff, explicit apply, audit receipt, cancel, undo/redo and validation. Preserve original raw data and source release. |
| EF08 | Real desktop user-path benchmark: import, inspect, focus, select, preview, apply, undo, recheck and export through visible controls in both apps. No direct store mutation or programmatic model repair. Record before/after counts, receipts, clicks and render evidence; private source files stay private. |
| EF09 | On matching legitimately analysis-ready models, compare signed displacements, support reactions, member forces/moments, stress, convergence and equilibrium. Report actual holds, not invented results. Positive/refusal synthetic tests and 1k/10k/50k scale checks; CI and independent review. |

EF01 is limited to explicit CII14 geometry-review inputs. It does not change
fitting reconstruction or repair behavior for other import contracts. The new
synthetic control deliberately places two same-station anchors 0.01 mm apart;
both must survive as separate exact nodes and be visible in TopoFix. The
existing source BLOCKED header remains HOLD. Later work must audit all other
importers for equivalent evidence preservation rather than assuming this
control establishes universal fidelity.
