# ISO10 — native reducer station envelope, not displacement range

Source pin: PipingTools_Analysis `622edddc88d560f0228f4f19c3757c55ec352f67`.
Independent native PCD pin unchanged: `1cd0a91ee33e0b48cade8ce398b3bac1bc701e19`.
Source project SHA-256 `9b3f0cd9bcb9722d74a7f9f1229d6f1de585447f8a4187d5998c331a6fcf3a74`, unchanged from #171.
This is an explicit mock concentric reducer route, not WT02 or actual vendor data.

## Correction
The original ISO Draw case reporter takes the greater of displacement-range
mechanical stress and the to-state sampled reducer pressure/mechanical VM
envelope. Native PCD returns the mechanical displacement range, a different
quantity. #171 withheld the scalar because they were not equivalent.

The scoped native comparison now consumes its actual recovered section
forces, effective taper dimensions and achieved pressure. An independent
host arithmetic computes the Lamé radial/hoop/closed-end axial stresses and
signed axial/bending/torsion at both circular surfaces and both bending
fibers. It selects the governing sampled station without changing the
native kernel, pressure/thermal strains, default solver or signed forces.
The two range quantities have distinct field names and UI labels. The
source-style compatibility envelope is not a mechanical displacement stress
or code ratio. Every result remains partial; no shell/junction, weld,
eccentric profile, collapse or code acceptability is claimed.

## Exact actual source / native results

| Range | Native mechanical MPa | Source ISO Draw envelope MPa | Native independently recovered source-style envelope MPa |
|---|---:|---:|---:|
| EXP | 10.35659532061626 | 19.450716532169988 | 19.450716532169988 (within existing tolerance) |
| EXP2 | 13.83671554049156 | 29.21436387653046 | 29.21436387653046 (within existing tolerance) |
| EXP12 | 3.384778199872362 | 29.21436387653046 | 29.21436387653046 (within existing tolerance) |

All five frames remain PARTIAL. Original 3000 signed/pressure comparisons
retained. Additional 1300 numeric signed station comparisons (65 samples ×
five achieved cases × 4 quantities), 120 numeric peak dimensions and signed
fiber stress comparisons (including governing VM), 3 actual source-style
range envelopes. Discrete station side, fiber and surface identities match.
Independent analytic control uses nonzero external pressure, signed axial,
bending and negative torsion at three stations; eight invalid or uncertain
inputs refuse. External pressure exceeding internal remains partial.
Source replay: `node scripts/replay-pts-reviewed-reducer-route.mjs ../pts-audit`;
fixture retains actual source reducerRecovery and actual signed stations.
No source repo modification or copied source stress scalar.

Ordinary source Run and engineering/code release remain HOLD. Benchmark1
still needs exact WT02 identification.
