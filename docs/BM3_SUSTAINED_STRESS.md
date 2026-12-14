# BM3 sustained stress recovery

In **3D Calc → BM3 source cases**, run a supported nonthermal sustained case, then open **Sustained Stress**. This diagnostic does not set allowable stress or claim code compliance. Results come from current frame-end loads and imported job inputs; no stored CAESAR result enters the calculation.

- Use the corroded bore for the pressure term and the corroded area and section modulus for axial, bending and torsion. Corrosion must be explicitly declared.
- Recover bend end actions in global coordinates, then resolve them against the physical arc tangent and bend plane. Do not use the FE chord axis as the physical tangent. Midpoints require a solved end in an equal-length chord chain. Both incident actions remain visible.
- Legacy Appendix D case indices are shown at supported bend stations. Unverified bend editions, ambiguous paths and unmatched stations remain visible as not scored. Weldolet runs and physical branch surfaces use the proven directional and axial-index scope; the existing comparison checkbox is off by default and does not change the solver.
- BM3 1001-P L6 and INLET L2/L4 cover solved-force recovery; L2/L4 are duplicate sustained expressions. BM4_L L6 is an independent reference arithmetic check only. Operating, expansion, occasional and the thermal case labeled SUS are outside this view.

[Hexagon CAESAR II Quick Reference, US code stresses](https://docs.hexagonppm.com/r/en-US/CAESAR-II-Quick-Reference/Version-14/1445475)

## Unflanged B31J-2017 elbows (B31.3-2022)

The BM3 source converter now carries the directional P1 factors and station evidence from the original input. For this verified scope the sustained bending indices use the pressure-corrected factors directly, with the verified torsion and axial indices of 1. Do not apply the legacy Appendix D 0.75 multiplier or use geometry-preview/chord factors. Missing or flanged-end evidence, unsupported torsion, or different pressure bases remain unscored. The review does not change the solved frame.

INLET L2 is W+P1 at 0.2 MPa. All 11 original bend records declare zero flanged ends. The independent comparison joined the original global end loads to component stresses by case, element and side and projected the actions on each physical section. Using the source-calculated indices and CAESAR actions reproduced the 42 reported element ends within 0.0015 MPa. With SA actions, all 42 agreed within 0.59%. L4 repeats the same load expression and result, so is not additional independent coverage. Node 129 marks the 45-degree station for bend 130, not its inlet; bend 130's inlet is shown as unscored. Neither case validates flanged B31J elbows, other load categories or a general code-compliance workflow.

References: CAESAR II v14 Users Guide, B31J Methods (https://docs.hexagonppm.com/r/en-US/CAESAR-II-Users-Guide/Version-14/1467330); original INLET ACCDB INPUT_BENDS, OUTPUT_GLOBAL_ELEMENT_FORCES and OUTPUT_COMPONENT_STRESSES, with MISC. BEND REPORT in the companion OUT.

## Source-bound sustained replay: one flanged elbow

The local command `node scripts/sa-sustained-source-replay.mjs <model.accdb> <report.out> <profile.json> <pinned-LFEA-checkout> <case-number>` runs a reviewed B31.3-2022 / B31J-2017 sustained `W+P1` case outside the three existing fixture IDs. By default it reads no CAESAR result tables. The source-bound `lfea-accdb-job-profile/v1` records the input SHA-256 and evidence. Its `sustainedReplay` member supplies `name`, `reportSha256`, `edition`, `caseNumber`, `expression`, `ambientC`, `bourdon` and explicit boolean `smooth90`. The original report corroborates the job, case, edition, ambient and Bourdon setting. Only the reviewed sustained expression is supported. Translation-only Bourdon uses the existing frame solver's pressure-extension path; it does not activate elbow opening. No thermal curve is required for this sustained-only replay.

The INLET rerun had one explicit single-flanged bend declaration (pointer 7). Using the source inputs gives K = 3.428053, in/out factors 1.609150 / 1.340958. Using independently solved SA forces/moments, the four bend-side sections were:

| CAESAR station | SA (MPa) | CAESAR ACCDB (MPa) |
| --- | ---: | ---: |
| 168 inlet | 50.75576 | 50.57131 |
| 169 mid, incoming | 58.18908 | 57.97538 |
| 169 mid, outgoing | 58.18908 | 57.97538 |
| 170 outlet | 62.18869 | 61.96200 |

Adjacent straight-pipe rows are not bend rows. Double flanged ends, K overrides on flanged elbows, operating cases and full code compliance are outside this replay. Private inputs remain outside the repository.

Append `--compare` to emit the JSON evidence ledger instead of native results. The reference reader runs only after the native solve. It distinguishes OUT bend ranges (not case-specific factors), uniquely matched ACCDB stress sections, native-only diagnostics, missing evidence and straight-pipe reference-only controls. Report line, ACCDB bend pointer, component stress row/end, units and source hashes make the comparison reproducible. A flange count does not prove which physical tangent carries the flange. This does not enable additional solver cases.

Reviewed replay requires unique bend pointer ownership and an explicit supported count. If the OUT also declares the count, it must agree. An explicit unflanged K override must survive compilation unchanged; a flanged override is not silently corrected. The source bend location is not evidence of which physical tangent is flanged.

### 3D Calc reviewed case workflow

1. **Params → Source mechanics → Reviewed case.** Reuse the current Params and ACCDB/UXML import route. In one collapsible card, show source report and model identity, code edition, load expression, active P1, ambient and Bourdon. Read-only source values and editable overrides are separate. Changing an input marks the result stale; it never overwrites the original settings or silently changes the reference.
2. **Results → Bend factors.** Keep the existing element-wise table and canvas locate action. Show the ACCDB flange count next to the applied K and in/out case factors. Separate geometry-only estimates from solved data. Use the report's physical station IDs when present; if the flanged side itself is not bound, show the count without guessing which side. Show why an unknown or two-end case is not scored.
3. **Results → Sustained stress.** Group inlet, midpoint sides and outlet under the bend. Keep adjoining straight-pipe sections in a separate group and optional CAESAR comparison in explicit columns (SA, reference, delta). No report output enters calculation inputs. Copy/export the settings and section evidence with the result.
4. **Acceptance.** On Windows Chrome, import the actual pair, verify L2 settings and four distinct bend-side rows, select and locate the bend, change a reviewed setting and verify stale-result behavior, and confirm the original unflanged fixture still works. An operating case or unverified end condition must not inherit the sustained result.

Local preview: configure `SA_BM3_LFEA_CHECKOUT`, then open **3D Calc → Params → Source mechanics: import reviewed case**. Select the ACCDB, its OUT report and the reviewed profile JSON. Use **Open reviewed case results → Run source case**. The view shows the source settings and a separate optional Bourdon override; changing it invalidates the previous result and hides the CAESAR comparison until source settings are restored and rerun. The comparison reads eligible CAESAR component-stress rows separately from the worker inputs. Adjacent straight-pipe controls are reference-only; they are not counted as SA bend comparisons. The existing built-in BM3 import path is unchanged.

After a successful current run, **Download reviewed results (JSON)** exports the case settings, source hashes, solved support loads and stress/factor evidence. CAESAR bend comparisons and adjacent straight-pipe reference controls are separate. What-if downloads record the override and omit all CAESAR reference values. The export does not embed the uploaded files or alter ordinary Results.
