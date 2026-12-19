# BM4_L ACCDB projection

Any CAESAR II ACCDB can now be loaded: see `docs/ACCDB_TO_UXML.md`. This page is about the checked BM4_L benchmark conversion only.

BM4_L is the CAESAR II ACCDB fixture with both geometry inputs and CAESAR results. The conversion uses the LFEA ACCDB reader and unit-normalization path. The separate input-only archive preserves source input tables and raw values, including case/load evidence not applied by Sketcher. The CAESAR `OUTPUT_*` tables are for the independent reference, never inputs to the conversion or solve.

The UXML drawing writes **mm, Z up**, with source axes mapped by the proper rotation (X, −Z, Y). Ordinary drawings still use geometric inference. Source-backed drawings may use `ENGINEERING-TOPOLOGY` in every engineering component's raw attributes, as an explicit JSON string:

- Span: `{"schema":"uxml-source-node-ids/v1","kind":"SPAN","i":"20010","j":"20015"}`, with EP1 and EP2.
- Elbow overlay: `{"schema":"uxml-source-node-ids/v1","kind":"ELBOW","at":"20120"}`, with CP, EP1 and EP2.
- Support evidence: `{"schema":"uxml-source-node-ids/v1","kind":"SUPPORT","at":"20030"}`, with SUPPORT_POINT.

Shared ID coordinates must agree. Distinct IDs are not snapped or merged. A coincident or repeated-node span is refused rather than invented. A file mixing explicit and implicit route components is not accepted as a source-defined topology. Support records attach by ID and remain subject to engineering review; they are not new solver assignments.

For BM4_L this preserves **96 spans and 97 route nodes**, including the 0.5 mm span and three approximately 1 mm spans. The attached 46 restraint rows preserve the original directionality, source type, and parameters. The four source reducer declarations and twelve bend overlays are retained. This does not establish equivalent reducer/bend constitutive behavior or same support/load handling in 3D Calc. Native LFEA mechanical comparison uses the separate input archive until those solver mappings are checked.

To regenerate the pinned fixture, run `node scripts/convert-bm4l-accdb-to-uxml.mjs <LFEA-checkout> <existing-empty-output-directory>`. Install the normal dependencies of both repositories first. Use the LFEA reader at `ccfb42f`. The exporter verifies the original ACCDB SHA-256 and refuses to overwrite generated files. It is not a general ACCDB importer.

## Import in Simplified Analysis (local Windows preview)

Set the LFEA checkout before launching the preview, for example in PowerShell:

```powershell
$env:SA_LFEA_CHECKOUT = 'D:\CodeE\LFEA'
npm run build
npm run preview -- --host localhost --port 53732 --strictPort
```

In **Sketcher → Import PCF / staged JSON / UXML / BM4_L ACCDB** or **3D Calc → Import PCF / UXML / BM4_L ACCDB**, select the original `BM4_L.ACCDB`. The preview hands bytes to the same converter as the CLI, on loopback only, without saving the database. The resulting UXML passes through the ordinary import path. Sketcher can export that UXML; the static deployed app can open it directly. An unsupported or invalid ACCDB is refused without replacing the current model. File names do not determine acceptance: the exact input digest does.

This is a BM4_L workflow, not generic Access support. The model is imported for geometry and source-evidence review. This is not a certification of the solver support laws, load cases, bends, reducers or result parity. CAESAR output tables are not supplied to the preview/model.

## 3D Calc handoff and benchmark boundary

Use the new converter output (older generated UXML has only raw reducer fields). Support Mapper still requires review. An explicit two-way vertical hold keeps the selected translation restrained in both directions and is not a contact. For the pinned BM4_L L5/L6 cases, the reported load-case friction multiplier is zero; the review applied an explicit coefficient of zero on the 26 rows with a nonzero source coefficient, retaining the original values. Do not copy that override to cases with friction enabled.

The four reducers pass directed inlet/outlet sections into the normal PCD taper path when **Use imported member T1/P1** is on. E67 and E75 resolve the zero raw outlet-wall entries with the matching downstream source member, not a wall default. E75 enlarges along the source direction. The exact declared tangents retain positive sub-mm straight spans; an overlap is still refused. Imported geometry and the reviewed restraints are not solver certification.

The production equilibrium guard is unchanged. The BM4_L mechanical diagnostic assembled 30 reviewed stations (29 two-way vertical holds and one fixed anchor), four tapers and 12 arcs. The unaccepted numerical outputs do not establish CAESAR agreement. Do not use them as final loads or code stress results.

### Numerical equilibrium recheck

The frame can lose small force terms beside large opposing terms from sub-millimetre spans. Balance is now evaluated from each member's relative deformation, with the same representation used for support reactions and member-end recovery. The existing factorization is used for bounded corrections. No span is merged, shortened or removed, and the 3D Calc acceptance limit is unchanged. The correction targets one thousandth of that limit to leave room for whole-model accumulation. Contact, rigid links, general constraints, junction and dynamic solves do not use this path.

Run the source input and reference output as separate data. A pass in numerical balance does not establish CAESAR equivalence. Report exact shared ends separately from ends that still need node/tangent correspondence, and keep load-model and material-basis differences visible.
