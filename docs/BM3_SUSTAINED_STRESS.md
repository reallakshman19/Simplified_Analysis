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
