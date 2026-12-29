# Explicit complete Sample Loop mock variant — native mechanical comparison

This is a **separate hypothetical reviewed mock** derived from the original
Sample Loop. It changes the incomplete source inputs deliberately and uses
those identical explicit values in both independent applications:
42.55 kg/m dry mass on each of the five physical members (including elbows,
for this numerical control only, not a vendor actual body weight), water
1000 kg/m³, zero insulation thickness, zero external gauge pressure,
closed-end pressure extension at 1.5 MPa. Original 6/5 IDs, radii 304.8 mm,
70°F installation and 350°F operation remain unchanged. The original
project and its known-load comparison are immutable and separately
identified. No assumption is applied to WT01 or a real plant.

Original PTS builder and actual original AUTO solve ran after serializing
and reopening the explicit variant. Frozen exact native project
`reviewed-complete-mock.uxml` SHA
d433877fb2c87c4420c8d7d83aea4d89c5b376719df4cbe0c6ee0cd9fd3247a1,
source oracle and five owner mass rows accompany it.
Source commit 622edddc88d560f0228f4f19c3757c55ec352f67; independent native
PCD engine commit 1cd0a91ee33e0b48cade8ce398b3bac1bc701e19.

| Quantity | ISO Draw | 3D Calc native PCD |
|---|---:|---:|
| Known physical mass kg | 541.619146550 | 541.619146550 |
| SUS guide Y displacement mm | −0.742521937 | −0.742521935 |
| OPE1 guide Y displacement mm | 6.837031352 | 6.837031351 |

Both native and original frames CALCULATED for SUS/OPE1/HYD. 216/216
signed node quantities meet the same fixed absolute/relative comparison
bounds. An additional 1,872/1,872 signed member-end force/moment and recovered
nominal/intensified equivalent stress, thermal strain and pressure strain
comparisons across all 39 exact original mesh children and three cases match.
Largest force difference 0.000002582 N, moment 0.004294823 Nmm, stress
0.000000015634 MPa; thermal and pressure strain differences exactly zero.
All five known dry, fluid and total owner masses also match.
Independent mass = sum over exact developed lengths of (42.55 kg/m +
π/4 × (219.08−2×8.18)^2 × 1000 kg/m³) with consistent mm→m conversion.
No missing masses or insulation terms remain in the mock. Neither code
allowables nor code combinations are qualified by this comparison:
original source cases CALCULATED with provisional source allowables, native
cases PARTIAL because code assessment is intentionally omitted. Target
status CALCULATED_FRAME_ONLY, not design approval; ordinary full model
Run remains HOLD. Source/target frame comparison uses actual imported
Calc project and separate native PCD worker, not the migrated PTS replay.
The original requested WT02 remains unidentified; this is not a claim of
Benchmark1 acceptance.
