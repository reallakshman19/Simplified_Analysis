# ISO06: original modern finite-normal REST (bounded Stage 2)
Source: PipingTools_Analysis pinned 622edddc88d560f0228f4f19c3757c55ec352f67.
The source UI creates REST through applyNodeSupport; its original writer and AUTO
solver were executed and reopened. Exact native UXML SHA-256:
`bec5273ffff8e81e2137c270a469e3f83cd4da326b43ff0995100f76ee8ee873`.
Reproduce from this checkout: `node scripts/replay-pts-reviewed-finite-rest.mjs ../pts-audit`.

4 nodes / 3 straight pipes, two authored finite positive normal rates 500/1100
N/mm, gaps .25/.75 mm, +Z, zero friction. Current source archive and live
working geometry/property custody are checked. Five named native frame cases
(SUS, OPE1, OPE2, SUS2, HYD) and three signed ranges were replayed. The OPE2
signed upward 1200 N tip load opens both supports, whereas OPE1 bears.
OPE1 N2 force 241.090142 N, signed clearance -0.4821802843 mm,
stored energy 58.12445664 Nmm; OPE2 N2 open at +0.01935306447 mm, zero force.
N3 OPE1 force 1510.624823 N, signed clearance -1.373295293 mm.

480 signed frame quantities, 117 range quantities and 90 face quantities/law
checks pass in the actual native worker. Closure checks independently
require R=max(0,-k*g), compression=max(0,-g), U=R^2/(2k), and k exactly
equals source. Invalid zero, negative, null, infinite rates, changed direction,
nonzero friction, tangential law, forged reaction/stiffness/energy are refused.
Existing rigid contact keeps complementarity; finite bearing reports signed
clearance/compression/energy distinctly. No altered imported model or native
default solve. Ordinary analysis remains HOLD; compound finite guides,
frictional finite normal/tangential law, two-way hold-down, source WT02 and
engineering/code release are not qualified here.
