# BM4_L ACCDB projection

BM4_L is the CAESAR II ACCDB fixture with both geometry inputs and CAESAR results. The conversion uses the LFEA ACCDB reader and unit-normalization path. The separate input-only archive preserves source input tables and raw values, including case/load evidence not applied by Sketcher. The CAESAR `OUTPUT_*` tables are for the independent reference, never inputs to the conversion or solve.

The UXML drawing writes **mm, Z up**, with source axes mapped by the proper rotation (X, −Z, Y). Ordinary drawings still use geometric inference. Source-backed drawings may use `ENGINEERING-TOPOLOGY` in every engineering component's raw attributes, as an explicit JSON string:

- Span: `{"schema":"uxml-source-node-ids/v1","kind":"SPAN","i":"20010","j":"20015"}`, with EP1 and EP2.
- Elbow overlay: `{"schema":"uxml-source-node-ids/v1","kind":"ELBOW","at":"20120"}`, with CP, EP1 and EP2.
- Support evidence: `{"schema":"uxml-source-node-ids/v1","kind":"SUPPORT","at":"20030"}`, with SUPPORT_POINT.

Shared ID coordinates must agree. Distinct IDs are not snapped or merged. A coincident or repeated-node span is refused rather than invented. A file mixing explicit and implicit route components is not accepted as a source-defined topology. Support records attach by ID and remain subject to engineering review; they are not new solver assignments.

For BM4_L this preserves **96 spans and 97 route nodes**, including the 0.5 mm span and three approximately 1 mm spans. The attached 46 restraint rows preserve the original directionality, source type, and parameters. The four source reducer declarations and twelve bend overlays are retained. This does not establish equivalent reducer/bend constitutive behavior or same support/load handling in 3D Calc. Native LFEA mechanical comparison uses the separate input archive until those solver mappings are checked.

To regenerate the pinned fixture, run `node scripts/convert-bm4l-accdb-to-uxml.mjs <LFEA-checkout> <existing-empty-output-directory>`. Install the normal dependencies of both repositories first. Use the LFEA reader at `ccfb42f`. The exporter verifies the original ACCDB SHA-256 and refuses to overwrite generated files. It is not a general ACCDB importer.
