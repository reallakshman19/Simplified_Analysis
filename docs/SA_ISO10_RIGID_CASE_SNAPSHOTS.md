# ISO10 — case-dependent standalone rigid physical mass snapshots

Source original PipingTools_Analysis pinned `622edddc88d560f0228f4f19c3757c55ec352f67`; native PCD pin unchanged `1cd0a91ee33e0b48cade8ce398b3bac1bc701e19`. Original source app authored explicit 4-node / 3-member mock, with a 400 mm valve body (not vendor data or WT02); exact UXML SHA-256 `1655c12f9cf2d226b7cf3abdd5d10a7c8ed54fccd7055d94ad80cdf14801fe98`.

## Actual defect and correction

The prior native rigid series precomputes insulation once in `computedArmMass`; the native member-case override whitelist does not apply that field during subsequent cases. Existing native series reproduces OPE2 valve insulation 0.854513201776 kg even when changed 40 mm / 140 kg/m³ should be 2.533380315855 kg. This is a real case-input ownership discrepancy, not a tolerance issue. The new opt-in comparison creates independent native physical snapshots per named source case, preserving exact node/member/owner IDs, COG, and signed operating loads. It recomputes explicit fluid and insulation from declared volume, envelope OD, thickness and density; no vendor/core/default modification.

| Case | Source/native total route kg | Valve fluid kg | Valve insulation kg | Valve total kg |
|---|---:|---:|---:|---:|
| SUS/OPE1 | 146.653983113 | 3.2 | 0.854513202 | 49.054513202 |
| OPE2/SUS2 | 155.969563974 | 3.8 | 2.533380316 | 51.333380316 |
| HYD | 155.658161548 | 4.0 | 0.854513202 | 49.854513202 |

All five frames CALCULATED in both original source and native PCD; code PARTIAL. Exact rigid COG [1140,35,10] mm. Independent physical formula annulus insulation `πt(D+t)Lρ×10⁻⁹`; volume × density; one declared dry body total. Signed original nodes, member forces, body root wrench, owner masses and all range endpoint differences compared.

Two actual original source runs: original registry and actual authored/reopened lossless source application AUTO. 490 source numeric case comparisons and 234 signed range endpoint differences each = 1,448 total comparisons, with independent physical mass checks. Actual live Sketcher → 3D Calc native worker and source hash binding; no route-specific fixed hash as acceptance criterion. Reject changed archive/source/lifecycle/worker receipt and scope beyond exactly represented standalone body/straight collinear PIPE chain, one fixed anchor, complete explicit source mass, volume, COG, and operating data. 11 malformed controls reject; shared tee changing case insulation, friction/history, noncollinear/direct sharp corners, arbitrary body mechanics and pressure/code local approval held.

The displayed EXP/EXP2/EXP12 quantities are signed endpoint force/movement/root-wrench differences. There is no fabricated scalar stress range or allowable. Ordinary source Run remains HOLD.

Replay:
`node scripts/replay-pts-rigid-named-cases.mjs ../pts-audit`
`node scripts/replay-pts-rigid-source-route.mjs ../pts-audit`
`node --test tests/sketcher-native-rigid-named-cases.test.js`
