# AC01–AC05 R01 source replay (2026-12-12)

Production source head e04b6b5dfe9a783a01cd98458d896a7e347b67c5; executed exact retrieved staged importer, its three dependency modules, and physicalPortAutoConnect.js in a JavaScript isolate (ES module import/export syntax removed solely to load local function dependencies). No browser / Node package build was run. ASIM source file benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json, 25,219,172 text characters, 4,608 records, 276 branches.

| Metric | Before | After |
|---|---:|---:|
| Nodes | 3955 | 3954 |
| Segments | 3670 | 3670 |
| Edge-connected groups (excluding isolated nodes) | 190 | 189 |
| Degree-one open nodes | 369 | 367 |
| Isolated nodes | 148 | 148 |
| Gasket spans | 682 | 682 |
| Source records | 4608 | 4608 |

Gaskets: 586 ~3.0 mm, 89 ~3.2 mm, 7 ~7.8 mm. Maximum measured gasket and non-PIPE span length drift: 0 mm across 682 and 2164 segments respectively. No deleted spans or zero-length/self-loop segments. One closure: B207-C1 VALV to B207-C0 GASK; same-branch adjacent source authority, gap 0.0010000000183936208 mm; two moved nodes. Candidate comparisons 17, one pass, repeat closure count 0. Import 95 ms, resolver 62 ms in one isolate run; not browser timings.

Controlled scaling (separated analytic PIPE/FLANGE assemblies each with 3.2 mm gap, not real plant models): 10,000 ports, 2,500 repairs, 5,000 segments preserved, 2,500 candidate comparisons, 1,141 ms; 25,000 ports, 6,250 repairs, 12,500 segments preserved, 6,250 comparisons, 2,770 ms. Both one pass; not browser timing. Fourteen direct resolver checks passed: gap, gasket, inclusive/excluded boundaries, anchored finite group, parallel, ambiguity, mismatch, restraints, closed end, idempotence, immutable source remap, empty selection, independent closures.

Remaining: 210 target-coordinate-missing TEE/OLET references (148 TEE, 62 OLET) are not ordinary gap closure. Many OLET center-to-branch distances exceed 25 mm and represent absent geometry; source HREF/TREF/HPOS/TPOS must reconstruct explicit missing port and correct owner. Four further TEE/OLET missing-source-port links. Other unresolved references and support isolation are unchanged. Actual screenshot differs from raw import by 21 nodes and 20 segments; no proof of repair of the exact live model. Legacy viewer route gasket addition and native/browser flows still require actual runtime verification.
