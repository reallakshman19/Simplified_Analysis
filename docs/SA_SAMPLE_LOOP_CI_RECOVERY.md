# Sample Loop hosted recovery (no tolerance relaxation)

PR #160 integrated browser shard 3, job 161372704562, failed because after
push the application showed "TypeError: Cannot read properties of undefined
(reading 'map')" in its panel error boundary. The exact screenshot/ARIA
context is in artifact 18006411914. Native project support evidence had
`rows:[]` but omitted the display contract `kinds`. The actual Calc
`browserTree` calls `uxmlSourceKinds`, which read `record.kinds.map`.
Populate display-only ANCHOR/GUIDE labels and ordinary empty/false evidence
fields while leaving `contract:false`, empty solver rows and raw-based HOLD.
New unit assertion exercises the actual browser-tree view model on the
original imported project. Hosted browser test remains unchanged.

PR #161 both candidate safety jobs 161374452748 and 161374469546 failed on
OPE1 with native known-load wrench closure. Reproduced with the exact
hosted Node v22.23.5 (local Node v24 had passed). Before correction original
OPE1 free residual 1.6987323761e-5 and global moment residual components
−0.0010345485, −0.0097853422, +0.0037745433 Nmm give norm > 0.01 Nmm.
Require the already implemented native member-deformation residual
refinement (explicit tolerance 1e−6, one correction observed). This
reduces original OPE1 free residual to 1.70199e−14 and global moment
norm to 2.85589e−6 Nmm, and complete mock OPE1 norm to 1.26655e−6 Nmm.
No solver default or existing acceptance/comparison tolerance changed;
receipt explicitly identifies the refinement. Existing source signed node
and member results still pass unchanged bounds on both Node 22.23.5 and 24.
Original and full mock scope, ordinary model HOLD and code withholding
remain unchanged.

Historical failed heads remain failed; successor carries the actual
correction. Hosted verification pending.
