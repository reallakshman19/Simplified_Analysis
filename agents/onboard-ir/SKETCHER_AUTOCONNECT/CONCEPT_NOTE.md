# Sketcher Auto Connect R01

Owner scope: Sketcher only. XML229 reference revision 8603aa311f7211abbd9247cc69c6c81fb771dda2. Physical ports not proximity node merging. 25 mm inclusive search limit configurable, with axial/lateral and diameter settings. Native JS, 3D spatial hash, source authority, one-to-one candidate selection, rigid movement closure, retained restraints, source ID remap and receipts, worker, native settings and one undo snapshot. The real ASIM-1835 dataset is the required witness: reported 682 gaskets, 276 branches, 4608 records. These counts were not freshly replayed here.

## Remaining engineering risk
Legacy import uses a separate 1 mm node merge and other proxy geometry. Added gasket spans to viewer adapter but full legacy port custody not verified. Explicit tee/olet missing third port reconstruction not implemented; do not infer a missing branch port by nearest distance. Candidate generation indexes degree-one physical ports, not all possible junction ports. Pipe direction/diameters require known compatible inputs; ambiguous cases remain warnings. No cross-tab solver changes. Fourteen in-process JS tests exercised the exact resolver functions, not actual repository/browser execution. No merge.

## Next production work
AC-R2: actual ASIM gap census and before/after source ledger, source-declared missing gasket and tee/olet ports, full import route checks, browser undo/redo native save/reopen, worker latency and scaling. Review reference PORT_POLICY.md and tests/test_port_policy.py. No manual-only workflow, no fabricated geometry.
