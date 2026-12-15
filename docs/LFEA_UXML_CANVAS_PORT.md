# LFEA UXML and Canvas port

References: LFEA checkout `ccfb42f`, particularly `src/core/geometry/adapters/uxml-{reader,restraints,restraint-directions,network}.js`, `src/workspace/lfea-model-review/lfea-geometry-review-svg.js`, and the SJSON viewport's support-visual modules. The latter supply display patterns; the CAESAR conversion's Y-up transform and special sentinels are not an SA display or export contract.

## Stage 1: evidence, not solver assignments

Read the explicit ENGINEERING-RESTRAINTS rows independently of SUPPORT-KIND. Keep per-record identity, the raw input, ordering, coordinate-frame fields and explicit values including zero. Expose declared kinds when browsing a node. No new solver restraints are assigned from row-only data. A 3D Calc import with declared rows on unassigned nodes opens for review. Existing legacy assignments are unchanged.

Baseline: SA retained zero usable support assignments from BM1; LFEA read ten support records. Now SA retains all ten BM1 source records (12 rows) at their attached nodes, and reads explicit OD and wall on all 15 pieces. S70 and S80 retain friction 0.3. The two numbers (declared source restraints vs assigned solver restraints) remain distinct. The BM1 fixture was copied from LFEA at the above revision, `benchmarks/LFEA/UXML/bm1-drawing.uxml`.

## Stage 2: display the restraint, not the selected node

Adapt LFEA's restraint geometry and camera sizing ideas to SA's existing Canvas. Show a one-way Rest, transverse Guide and axial Line Stop with distinguishable symbols, and preserve all rows at a shared node. Draw a directional arrow only when the frame/host proves the axis, not from a classification string or the largest global axis. Selection opens the tag, source/assigned status, attachment and row values in the inspector. Unattached/ambiguous records remain available for review; do not reposition them automatically.

## Stage 3: editable Canvas and UXML export

Use SA's existing pinned PCD reader and writer; the latter already preserves raw restraint rows on a decode/re-encode. An editable export must instead rebuild from the current model and track ports, identities, coordinates, sizes and restraint rows, with explicit handling for unsupported edits. Prefer LFEA's source-backed rules for sizes and attachment. Do not inherit its analysis defaults or its CAESAR-only coordinate transform. Prove import → Canvas edits → export → reopen with the BM1 and three editor fixtures and compare untouched bystanders. Do not equate matching counts with identical analysis or geometry.

## Implementation checkpoint

- Source glyphs are shown on the selected node in Sketcher and 3D Calc. The vector is derived from the explicit row/attachment, SJSON source orientation, and live pipe axis where needed. Ambiguous or unsupported directions retain their tags but do not get an arrow. The overlay and inspector never impose solver restraints.
- Sketcher’s Export UXML applies OD/wall edits on identifiable existing source PIPE components. If a source pipe spans multiple canvas pieces they must agree on section. The writer replaces only the edited component data payload; untouched UXML, attachments and restraint rows remain unchanged. Topology, node positions and other property edits are refused explicitly; Sketcher’s own Save remains available.
- Real Windows Chrome: PS-12248 shown on B0-N23; BM1 E40-45 wall changed 9.525 → 10 mm through the Sketcher UI, downloaded and reopened at 10 mm. The file diff contained one field; LFEA’s own converter reopened it as 15 elements and 10 supports.
