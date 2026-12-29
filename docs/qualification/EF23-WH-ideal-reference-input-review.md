# EF23 W+H explicit ideal restraint input review

This is a separate mechanical reference input UI, not an analysis release.
The owner-confirmed constant-effort report must match the unchanged embedded
CII source hash, station, force and report bytes. W+H contains gravity and
the reviewed H force only, with thermal, pressure, other force/displacement
vectors and code-stress evaluation excluded.

For this bounded reference the user explicitly selects ideal zero-gap supports
with no friction. Only native large-stiffness (>= 1e10 N/mm) rows with exact
zero gap/friction, grounded anchors and checked translation/guide/stop directions
are eligible. The raw high stiffness is retained; equivalence to the finite
source law is not asserted. [Native sign convention](https://docs.hexagonali.com/r/en-US/CAESAR-II-Applications-Guide/Version-13/329408)
gives the free direction. Native Y-up is mapped via explicit X,-Z,Y to project
Z-up. Each row is matched to original station, owner and exact location or
source-reviewed far tangent. Exact repeated bilateral rows become one ideal
group while every original line and raw stiffness remains visible. Nonidentical
overlapping laws, finite/gapped/frictional and connected restraints are refused.

Preview, cancel, accept and Undo are evidence-only transactions. No source
file, restraint geometry, solver settings or existing Calc HOLD is changed.
The separate physical benchmark still requires complete member/weight review,
a frozen case-input manifest and independent equilibrium checks.
