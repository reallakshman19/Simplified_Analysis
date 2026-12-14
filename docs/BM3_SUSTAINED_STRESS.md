# BM3 sustained stress recovery

In **3D Calc → BM3 source cases**, run a supported nonthermal sustained case, then open **Sustained Stress**. This diagnostic does not set allowable stress or claim code compliance. Results come from current frame-end loads and imported job inputs; no stored CAESAR result enters the calculation.

- Use the corroded bore for the pressure term and the corroded area and section modulus for axial, bending and torsion. Corrosion must be explicitly declared.
- Recover bend end actions in global coordinates, then resolve them against the physical arc tangent and bend plane. Do not use the FE chord axis as the physical tangent. Midpoints require a solved end in an equal-length chord chain. Both incident actions remain visible.
- Legacy Appendix D case indices are shown at supported bend stations. Unverified bend editions, ambiguous paths and unmatched stations remain visible as not scored. Weldolet runs and physical branch surfaces use the proven directional and axial-index scope; the existing comparison checkbox is off by default and does not change the solver.
- BM3 1001-P L6 and INLET L2/L4 cover solved-force recovery; L2/L4 are duplicate sustained expressions. BM4_L L6 is an independent reference arithmetic check only. Operating, expansion, occasional and the thermal case labeled SUS are outside this view.

[Hexagon CAESAR II Quick Reference, US code stresses](https://docs.hexagonppm.com/r/en-US/CAESAR-II-Quick-Reference/Version-14/1445475)
