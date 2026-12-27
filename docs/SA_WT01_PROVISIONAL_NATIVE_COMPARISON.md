# WT01 provisional native source comparison — not WT02

The user asked for WT02, which is not present in the pinned source; the
mock loader identifies WT01_C2. No identity substitution is made.
Source pin PipingTools_Analysis 622edddc88d560f0228f4f19c3757c55ec352f67.
Native independent PCD pin 1cd0a91ee33e0b48cade8ce398b3bac1bc701e19.

The exact WT01_C2 fixture was first reopened with the original source AUTO solver entry point, with an explicit empty loaded catalogue-row snapshot in both applications. This is the original no-loaded-catalog known-load run, not certification of all possible desktop catalogue selections. It
requires source review of S05 clearance direction and S06 spring rate.
For this **provisional mock** alone apply the existing source test inputs:
S05 explicit vertical lower rest and ±3 mm Y guide, S06 spring 2000 N/mm Z.
The reviewed public UXML SHA is
29592e83cf6b56df6b58de5ad4f045489b6e8a0f6822dbaf5dbdb222b6ad564f.
The native lossless project created by source toIsoUxmlXml has SHA
5147792d03ff3734b19348ac54c91129954e5af04bcc611268f315e1204d49b4.
Its original and source-native-reopen solves have identical signed node
arrays; do not use the source public edit export that changed mass/IDs.
The source original remains immutable.

Target native geometry reader admits all 40 exact nodes and 39 original
members, including 4 250 mm-radius arcs, 6 tee arms with two distinct
physical owners, reducer inlet/outlet, flanges, valve, gaskets and two OLET
body/offset members. Eleven actual source supports retain exact anchor
IDs and source evidence; display projection does not become solver
authority. All raw owner/port, input and support information retained;
ordinary full-model Run and design/code remain HOLD. In the explicit
scoped comparison the actual target Calc model and retained raw source
are checked for equality, then native PCD uses the original direct
physical arcs, source rigid bodies, explicit spring and six unilateral
frictionless contact faces. No source solver replay is used on target.

Native unmodified screening grade alias used a legacy family expansion
curve. Initial OPE maximum reaction difference 1.063877 N, moment
888.872885 Nmm, movement 0.002139608 mm. Source A106-B is mapped to the
same repository screening modulus/expansion tables as original source,
with source grade preserved and no default change. Example S1 thermal
strain 0.002879833333 source and native; before mapping 0.002879962963.
All numerical comparisons use the fixed existing signed node/member
thresholds, no tuning or tolerance relaxation.

| Quantity | Original ISO Draw | Native 3D Calc |
|---|---:|---:|
| Known mass kg | 1423.637100789 | 1423.637100789 |
| SUS S06 spring FZ N | +3.413201690 | +3.413201690 |
| OPE1 S06 spring FZ N | −3841.613659441 | −3841.613659434 |

Across SUS/OPE1/HYD 1,440 signed original node components and 4,560
recovered flexible-member force/moment/stress/thermal/pressure strain
quantities match (6,000 total), plus the six contact face modes/reactions/
clearances per case and 35 physical-owner known mass rows per case.
Worst moment difference 0.00894 Nmm, movement 2.39e-9 mm, nominal and
intensified stress difference about 4.02e-8 MPa; thermal/pressure strain
exact. Scoped global equilibrium checked using dimensioned force/moment
scale with stricter relative 1e-8 than the native audit default 1e-6.
No physical release: both frames PARTIAL because source pressure
MEMBRANE_ONLY, missing physical masses and unknown fitting input basis.
Nine dry owner rows incomplete; eight rigid owner rows also have
unknown physical insulation OD and fluid volume. Native ledger previously
reported insulation known despite absent rigid-body OD; scoped reporting
retains explicit source-geometry unknown flags without inventing a mass or
changing the native kernel. Source reported coverage retained alongside
native coverage. Original source catalog/owner masses remain unresolved.
Reproduce the exact source project and original/reopen source checks using `node scripts/replay-pts-wt01-provisional.mjs /path/PipingTools_Analysis`. No benchmark acceptance until exact WT02 identity and full requested
scope are confirmed.
