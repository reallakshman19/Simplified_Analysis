# SK13 — catalogue coverage and rights reconciliation
Scope: Simplified_Analysis Sketcher only, based on SK12. No new solver defaults or engineering release. Reference PipingTools_Analysis `622edddc88d560f0228f4f19c3757c55ec352f67`; pin tree `74b54e021315f6a65b61b3b6855358417e53706c`; public normalized artifact manifest SHA256 `dbfb712adb478d5cdbfe08153cd8584243b4e2e8682ffed2ccc2c049f3536db3`.

## Reconcile denominator, not inflated row parity
The prior gap plan counted 4,017 extended Sketcher projection rows against an older 14,967 reference-row estimate. At this exact pin the *whole normalized directory* has 49 files and 17,318 rows. Only 27 normalized files / 7,519 rows are in the public downstream export manifest; 22 non-listed files / 9,799 rows remain held. Those counts include duplicate keys/versions, unsupported families and configuration placeholders. The aggregate audit covers public exact family/size/schedule/branch size and small schedule/rating/facing keys, source-field availability and mass coverage, not a claim that every key is mechanically qualified.

- Public exact keys: 6,408; 6,292 already represented by a stored legacy key (not necessarily physically placeable).
- Missing unique keys: 116. Exact public source projection brings 47 to geometry-only placement and 69 to reference-only lookup, with explicit unavailable fields and no attachment/physical insertion. No nearest-size/rating/schedule substitution.
- Public PIPE 933 rows collapse to 489 distinct exact keys, all already represented, no extra pipe rows and no overlapping OD/wall/mass discrepancies. Keep existing pipe lookup and solver properties unchanged.
- 40 class 400 RF WN/blind flange keys (20 each), exact source geometry; 7 of 12 missing gate valve keys have source face-to-face; 5 gate rows lack this dimension and are reference only. Five slip-on flange and 59 OLET family keys are reference only (22 sockolet, 24 threadolet, 13 elbolet); source height is not a guessed host-port offset.
- Five existing class 600 RF WN exact keys contain conflicting source length: NPS 2 (73/110), 4 (102/145), 6 (117/170), 8 (133/190), 10 (152/215) mm. Existing source metadata/graphs preserved, but a newly placed physical component is refused even if a caller supplies a historical receipt. RTJ keys unaffected by this specifically RF conflict. No automatic choice or silent correction.
- Three gasket rows have missing-dimensional status, two supports are configuration placeholders. Six unknown reducer rows remain unavailable for placement. Source field count and differences are in machine-readable manifest. Existing historical RTJ catalogue remains as previously pinned; it is not expanded from the non-listed reference package.

## Source custody
Reference source-use policy says SOURCE_RIGHTS_NEED_OWNER_VERIFICATION. Only public normalized artifacts explicitly in the downstream manifest are used. Source filename, normalized path, immutable input SHA, source row, dataset version/status, and field basis retained for each projected scalar. No raw database tree contents or raw path links copied. Non-listed normalized inputs counted only; no rows from those inputs added. This does not establish intellectual-property ownership or license rights for wider redistribution; owner verification remains necessary for raw or third-party source expansion.

Reproduce offline from the exact pinned reference checkout:
`python scripts/reconcile-sketcher-catalogue.py ../PipingTools_Analysis --check`.
Deterministic audit output includes each public file hash, family counts, exact conflict alternatives, and separate per-family lazy projection file hashes. No source-value guessing.

## Implementation and gates
The catalogue panel shows the inventory totals, missing fields and clear physical eligibility. Only requested supplement family is lazily fetched; legacy lookup precedence unchanged, no data brought into unrelated calculators. Every new physical WN, blind flange and gate valve receipt is explicitly marked GEOMETRY_ONLY_UNQUALIFIED, and existing Sketcher analysis input defers run; no inherited solver defaults are changed. Existing reference-only records cannot be attached or placed. Source conflicts halt both GUI and direct new-inline command.

Focused tests: all 116 exact keys, all 47 geometry-only placements and exact inversion, all 69 reference-only refusals and all five length-conflict controls; browser tests use native load, real graph picks and catalogue UI, 3 dimensional applications, 5 reference-only controls, 5 conflict controls, 2 missing-near-key controls, and request-level lazy family proof. Run final hosted qualification before declaring verified.
