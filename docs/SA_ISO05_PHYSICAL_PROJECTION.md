# ISO05A — immutable UXML fitting geometry
Source reference: PipingTools_Analysis `622edddc88d560f0228f4f19c3757c55ec352f67`.
The actual WT01_C2 source and target fixture share SHA-256
`1c0e054500db018a9daae0ae6b2bd31bb837131d436994ed80e4b70b1088d95c`.
The independent reference is the source repository's actual importer output,
frozen before comparing the new adapter.

In Sketcher, import the UXML, open Model explorer → UXML physical fitting
review → preview → apply. One undoable transaction. The original import
(default, unchanged) has 35 nodes / 34 segments. The reviewed physical
geometry has 40 / 39, one connected group, zero topology errors, all 11
original support stations and all raw UXML records unchanged.
Four exact 250 mm radius bends, two three-port tees, and one OLET with
84.15 mm radial offset and 38.1 mm physical body. The 0.79 kg declared body
mass is retained once, not duplicated on the radial offset. Geometry-only
mechanics HOLD, including the source guide gap / spring stiffness.
All coordinates and typed member endpoint pairs match the frozen source
within 0.000002 mm in Z and right-handed Y up; inherited import support
station rounding is retained, not silently overwritten.

First bounded pass: original pristine UXML projection only, 2 MB / 5,000
members maximum. Existing native graph edits are refused; no inference
from nearby geometry, support replacement, solver-law or default change.
Native JSON can preserve the projection and its audit receipt; original
source is not rewritten. Independently qualified fitting mechanics,
source-owned edits and larger source projection remain open.

Note: the earlier ISO02–ISO04 new browser specs were not explicitly named
in the existing Sketcher candidate workflow. This cumulative candidate
adds their actual execution, alongside ISO05; hosted prior check counts
do not prove those omitted new browser journeys. Native PDF execution
and earlier focused local checks are distinct evidence.
