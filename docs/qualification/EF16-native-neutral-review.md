# EF16: native CII14 auxiliary evidence (review only)

Baseline: EF15 exact source envelope checksum and immutable source CII bytes. This extension extracts declared controls from the already verified original bytes, not from a guessed UXML projection. The independently reviewed source layout is restricted to the observed CII14 mm/N variant; unsupported/malformed layouts remain HOLD.

## Authority and boundaries

- [Hexagon CAESAR II neutral file overview](https://docs.hexagonppm.com/r/ru-RU/CAESAR-II-Users-Guide/Version-12/337037) explains the neutral interface and version variability.
- [Hexagon Documentation Site Export, Feb 2023, neutral file sections, mirrored](https://www.scribd.com/document/695145390/Caesar-II-User-Guide-Neutral-file-details) records the fixed-width material, force/displacement, hanger and allowable layouts.
- [AVEVA Plant PSI User TM-1503 §11.3, mirrored](https://pdfcoffee.com/257197051-tm-1503-aveva-plant-12-series-pipe-stress-interface-user-caesar-ii-5-1-rev-5-0pdf-pdf-free.html) lists the neutral restraint integer enumeration used by the interface. The supported translation-bilinear types here are 36–38, 42–47. [Hexagon Applications Guide, bi-linear restraints, mirrored](https://www.scribd.com/document/812869526/Ceasar-2-Application-Guide) describes type-specific K1, K2 and Fy. [Hexagon Users Guide v13 Type](https://docs.hexagonali.com/r/en-US/CAESAR-II-Users-Guide/Version-13/335364) describes translational bilinear types and the free-direction sign convention.
- Numeric source law fields and direction cosines are preserved. K1/K2 in N/cm require conversion by 0.1 to N/mm. A missing/inconsistent unit, non-unit vector, zero K2 or ambiguous connected law is not qualified. Unknown code or unsupported law remains read-only. This is not a CAESAR v14 solver or verification of cyclic/unloading constitutive behavior.
- The exact native force/displacement section is read as 20-line auxiliary blocks, 2 possible stations and their 9 source vectors, six components per vector. Preserve native ordinals; only checked force N and moment Nm → Nmm; free displacement sentinel 9999.99 → null, explicit zero retained. No automatic case combinations, axis transformation or prescribed DOF transfer.
- The one-hanger/no-nozzle source layout is read only when the exact section length matches. Zero rate, zero theoretical cold load and zero constant effort indicate a design request, not a zero-stiffness support. A separate actual design report is needed to approve the H loading; this parser does not infer a spring selection.
- Preserve material integer IDs per element, and native code IDs/first allowable fields (raw source units, no guessed code edition or DB mapping). No model changes, solver-default changes, engineering release or license-dependent comparison.

## Gate

Synthetic fixture tests verify units, unknown-unit refusal, signed vectors, FREE vs explicit zero, hanger design request, source IDs and source HOLD. Browser review must expose the typed law, hanger and load vectors without releasing Calc. Real source engineering evidence stays private.
