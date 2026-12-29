# ISO08 — independently recovered rigid root and supplied hotspot references

Scope: opt-in source-bound standalone rigid valve, flange or rigid body on the existing bounded native rigid named case route. Original UXML and default calculation remain unchanged. Shared tee arms and kinematic offsets are not body roots. Select a real physical case and explicit reviewed annulus, factors and reference document. The worker requires the achieved independent native PCD signed subtree wrench at the exact source root, full global orientation and closed-end case pressure; the host rechecks the exact digest, case, geometry, root loads and independently recalculates the receipt. A source-bound JSON review is optional. Example: `tests/fixtures/uxml/pts-rigid-named-cases/root-oracle.json`, cases.OPE1.review (synthetic dimensions and coefficients; not vendor data).

Independent arithmetic: annular area, second moment, longitudinal and bending stress, signed torsion, Lamé radial/hoop/closed-end membrane and neutral-axis transverse shear; source-style reference envelope combines separate maxima conservatively. Supplied signed global influence tensors superpose all 48 coefficients before computing von Mises. Every zero must be explicit. Optional reference limits are not code allowables or engineering approval. No body/seal/weld, buckling/collapse, fatigue or code qualification. No invented vendor coefficients.

Original Pinned PTS 622eddd replay: `node scripts/replay-pts-rigid-root.mjs ../pts-audit`. Same exact frozen original UXML, actual original AUTO frame wrench, original component recovery, separate explicit synthetic reviewed reference. Target uses actual current Sketcher import → Calc archive → native PCD worker → independent arithmetic. 175 paired numeric comparisons over five cases plus rotated analytic control, signed cancellation, bad section/unsupported member/missing coefficient/wrong source/forged/stale rejection.

| Case | Root MPa | Synthetic hotspot MPa |
|---|---:|---:|
| SUS |16.747184|356.527209|
| OPE1 |16.747184|356.527209|
| OPE2 |25.920340|186.010440|
| SUS2 |25.920340|186.010440|
| HYD |32.512941|381.112450|

All five synthetic hotspot references exceed the supplied 100 MPa threshold; nothing is labelled an engineering pass. WT02 identity is still unverified and this is not Benchmark 1.
