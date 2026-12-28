# ISO08: original 45–90 welding bend factor trace, zero attached rigid ends

Explicit opt-in separate pinned original PTS piping-load-cases route;
ordinary Calc still HOLD. Source pin 622edddc88d560f0228f4f19c3757c55ec352f67.
Actual original arc creator/source writer/reopen/AUTO and current original
source archive handoff. Two source controls, no fixture ID inference:
- 45° true circular arc, R300 mm, explicit pressure correction YES;
  native UXML SHA 543759989652fa8b75f1d944f79080095eb6a6846706eac0cad5cfa4b7aa06b9.
- 90° true circular arc, R300 mm, explicit pressure correction NO;
  native UXML SHA f9fccdc1515c7f27fd9237b2d74c023e851558daa9e4c7b1b52bccd66c372a09.

Each source file is four nodes/three members, explicit Carbon Steel annulus,
mass, process, one anchor, source OPE2 and HYD, no rigid/contact/spring
mechanics. Explicit method B31J2017_WELDING_BEND, STANDARD_165.
Angle range 45–90°, adjacent exact pipe tangents, case pressure and
physical arc radius checked; no fallback to nominal factors, unsupported
local solver or guessed settings. Source original actual five frame
cases and three signed ranges per model. All source arc children reported.

Independent formula: r=(D-t)/2; h=tR/r²; k=max(1,1.65/h/dK);
i_in=max(1,.9/h^(2/3)/dI); i_out=max(1,.75/h^(2/3)/dI).
For explicit YES, dK and dI use exact case pressure and achieved E;
for NO both are unity and the applied pressure/E references remain null.
Verify exact factor method/pressure/rigid-end count, applied per-child
flexibility and directional section recovery, and current receipt.
45° OPE1 k=7.336760933535343, SIF in=2.410243103169302,
out=2.008535919307752; OPE2 k=7.244657986372217.
90° uncorrected k=7.477990684596576, SIF in=2.464770532664909,
out=2.0539754438874245.

Actual source/native-host pinned PTS worker two test controls:
45° 1200 signed frame +468 range +350 factor +5 case mass = 2023
numeric comparisons. 90° 1840 signed frame +780 range +450 factor
+5 case mass = 3075. Total 5098 numeric comparisons. Forged applied
k/SIF/pressure or end count refused. This compares source through
an isolated PTS diagnostic; not native PCD solver parity or engineering
code approval. Explicit approximate CIRCULAR_BEND_SCREEN, one/two actual
rigid ends and their corrections, local port indices, rigid/vendor body
and source WT02 remain unqualified.
Reproduce: node scripts/replay-pts-reviewed-source-45-bend.mjs ../pts-audit
and with --90; use Node22.
