# ISO09 — industrial N48/N96 single-anchor rack comparison

Pinned source `622edddc88d560f0228f4f19c3757c55ec352f67`, actual original `scripts/iso3d-rack.mjs` and `gates/ui-iso3d-rack-friction.gate.test.js`. Fresh source gate: 4/4. `scripts/replay-pts-rack-reference.mjs` uses original compiler, original history adapter and original engine on the four original fixed synthetic controls and freezes their canonical request digests, signed terminal translations, accepted stage identities/factors, contact values and convergence metrics. Target fixed-reference builder matches all four original input hashes; separate worker uses migrated PTS kernel, not a new independently calculated physical oracle. The original gate tolerances were not relaxed.

| Original reference | Migrated PTS endpoint | Linear solves | Dissipated work (Nmm) | Independent native direct | Native explicit accepted-stage replay |
|---|---|---:|---:|---|---|
| N48 warm | OPE | 146 | 660361.911947 | PARTIAL / SUS | PARTIAL / SUS |
| N48 cold | OPE | 138 | 660361.923519 | PARTIAL / SUS | PARTIAL / SUS |
| N96 warm | OPE | 356 | 2580898.334107 | PARTIAL / SUS | PARTIAL / SUS |
| N96 cold | OPE | 350 | 2580898.334107 | PARTIAL / SUS | PARTIAL / SUS |

1,366 paired discrete/numeric checks; exact source terminal translation and work warm/cold meet 1e-6 original criterion. Migrated accepted equilibrium/contact residual gate maintained. Independent PCD native direct does not implement source adaptive history dispatch (native `solveContactHistoryKernel` ignores adaptive object). Native explicit source accepted-stage replay still fails operating contact equilibrium, showing this is not simply a missing adaptive dispatch. Both results preserve the last accepted SUS and withhold rejected physical results. Actual failed OPE slip-direction residuals are about 2193.044922 N (N48) and 2578.538781 N (N96) at 80 iterations. These residuals are exposed only as diagnostics; no fabricated code utilization or native operating displacement. No tolerance/iteration/default changes.

Actual worker path exposed from 3D Calc → Contact diagnostic → Original N48/N96 industrial friction benchmarks. This is a bounded fixed source fixture unrelated to user's currently loaded model. Not native solver parity, plant engineering qualification, independent material/allowable authority or WT02 Benchmark 1. Native source contact history remains HOLD outside the qualified path.
