# ISO10 — reviewed general original source contact and spring equilibrium

Original PipingTools_Analysis source pin `622edddc88d560f0228f4f19c3757c55ec352f67`; independent native PCD pin unchanged. Actual source authoring/reopening and AUTO from the pinned source, then retained lossless XML through live Sketcher import and Calc handoff into the independent native worker.

Source SHA-256 `6d43bc04de9ee13fda1c8db46a324686d05d72f0a087160dee2161f7a71f20bd`. A separate four-node, three-member mock straight route with explicit per-member process/mass and operating ranges (not WT02).
* N1 fixed anchor
* N2 explicit 250 N/mm vertical spring, no preload
* N3 frictionless lower rest with 1 mm initial clearance, opposed Y guide faces with 0.6 / 0.8 mm side clearances

The live source anchor and exact support ID/retained metadata are checked, rather than forwarding the geometry-only display flags as fixed support laws. The positive rest clearance is accepted in the geometry-only import, then its true gap and normal are preserved in the reviewed native diagnostic. Exact spring rate, true support ownership, unique named faces, contact signs and explicit source clearance rows are required. Finite normal stiffness, nonzero friction, disabled/contradictory faces, other support presets/unknown axes, spring preload, and changed live support data remain outside this reviewed scope. No general normal Calc or path-dependent friction/history qualification is granted.

| Case | Native / source total mass kg | N2 spring reaction N | N3 rest reaction N | N3 +Y stop reaction N |
|---|---:|---:|---:|---:|
| SUS | 261.656487528 | 98.411505355 | 1664.706199505 | 0 |
| OPE1 | 261.656487528 | 98.411505355 | 1664.706199505 | 0 |
| OPE2 | 285.397880298 | 172.328193548 | 748.789474640 | 2496.875794401 |
| SUS2 | 285.397880298 | 172.328193548 | 748.789474640 | 2496.875794401 |
| HYD | 296.971746521 | 101.726949730 | 1896.068728197 | 0 |

Five native frames CALCULATED with source achieved contact state, source range endpoints and signed reactions/movements/member forces. The independent native case registry solves unique frictionless equilibria; source AUTO uses its own history. No inference of equivalence for intermediate history or friction. All 480 signed original node/member quantities, 30 signed contact quantities, 117 range quantities (627 source comparisons) match; additionally 20 independent physical law checks for spring `R=-ku` and exact signed face clearance. Contact closure requires converged frames, nonnegative normal force/gap and complementarity; native contact path does not provide the linear member-deformation residual receipt, so it must still satisfy the same explicit force/free-DOF/global moment residual limits. No tolerance changes. All original source and normal Calc holds preserved. Target code ratios remain partial. Replay: `node scripts/replay-pts-reviewed-contact-route.mjs ../pts-audit`.

Separate native support law tests cover twelve malformed/unsupported forms. Browser checks actual source import, named case results and guide face transition OPEN → NORMAL, and ordinary model HOLD.
