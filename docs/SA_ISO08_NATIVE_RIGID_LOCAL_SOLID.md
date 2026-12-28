# ISO08 — reviewed rigid rotational profile on native achieved body loads

Optional profile in the existing explicit root review JSON. It is separately reviewed, including source and exact inlet/far-end annuli, physical case, and explicit radial stations and mesh. The independent native PCD snapshot worker provides actual converged root wrench, exact orientation, mass, COG and signed body force from the physical case. The host verifies exact COG from the declared owner, case mass/acceleration, unchanged source and Calc snapshot. A separate source-pinned PTS rotational-kernel worker executes original rigidLoad/solidForces/localSolid; the native root wrench is not transported twice. Actual COG weight is subtracted only past its station. Source and local input digests are distinct. The offset COG mode is an axisymmetric section envelope, not harmonic recovery. No fabricated vendor geometry or code authority.

Actual source comparison: original frozen UXML and separate source-writer centered COG synthetic variant; original PTS AUTO frame + original component recovery against actual Sketcher→Calc→native PCD case worker then the same PTS rotational kernel. Replay: `node scripts/replay-pts-rigid-local-solid.mjs ../pts-audit`. Both profile and centered source variant are explicit synthetic controls, not vendor evidence.

| Physical case | COG | Source/native profile MPa | Mesh peak change | Mode |
|---|---|---:|---:|---|
| OPE1 original | fraction .35 + [0,35,10] mm | 23.501238 | 7.540385% | Axisymmetric + section envelope, mesh HOLD |
| OPE2 separate centered variant | midpoint, zero offset | 40.454634 | 4.398894% | Harmonic Q4 + section envelope |

Source/native compare signed wrench, mass/weight/COG, coarse/fine/peak locations and stresses, combined reference, mesh change, modes and harmonic distributions. Bad root/far section, invalid station, missing source, oversize mesh, forged worker receipt and stale state are refused. Native ordinary Calc remains HOLD; no shell/body/seal/weld/collapse/fatigue, vendor or code qualification. WT02 Benchmark1 still unverified.
