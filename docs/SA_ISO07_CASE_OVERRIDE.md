# ISO07A — named state member/node overrides
Source PTS case editor and `frameCaseInputs` at pinned upstream
`622edddc88d560f0228f4f19c3757c55ec352f67`. Use the existing opt-in,
source-independent 3D Calc named-case diagnostic; no vendor source changes.
Member fields: signed thermal strain, positive elastic modulus, nonnegative
fluid density. Node fields: all six force/moment components in N/Nmm.
Exact current stable member/node IDs required. Per-case pressure remains a
single uniform supported pressure basis (not differential pressure thrust);
HYD fluid remains uniform. No arbitrary restraint, soil/contact, prescribed
movement, source-bound archive or equipment claims.

Actual two-segment worker benchmark: L=1,000 mm each, OD100, WT5,
E=200,000/100,000 MPa, strain .001/.003, tip +2,000 N,
fluid rho100/900 kg/m³. Compare signed reaction -2,000 N,
node displacements 1+FL/EA and 4+FL/EA+FL/(E2 A), exact dry+fluid mass,
and attained per-member strain/E/fluid receipt. All state/member coverage
rows and signed ranges are diagnostic only, with no code ratio. A change
in stiffness, density or nodal load prevents an expansion-only label.
Host receipt binds exact request and refuses falsified attained properties.

Actual UI exposes per-state member/node JSON fields. Native case settings,
defaults and reports untouched. The full source-bound compiler and persisted
native advanced case editor remain open. 
