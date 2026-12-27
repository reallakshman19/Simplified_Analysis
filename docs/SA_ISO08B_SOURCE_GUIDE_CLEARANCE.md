# Source compound guide clearance — explicit HOLD and isolated kernel proof

A normal generated PTS REST_GUIDE support writes three independent faces: upward bearing at zero, and the two lateral faces at ±3 mm. Its shared GUIDE row nevertheless has gap:null; the signed dimensions live in PIPETOOLS-SUPPORT-CLEARANCES. Previous native import flattened the two lateral faces to a hard hold without reporting the missing law. This candidate recognizes that evidence and prevents a production result where an unsupported side or opposed face is silently substituted. Direct legacy import and Sketcher handoff both remain HOLD across Run. Zero bilateral guide clearance is distinguished from missing, asymmetric, one-sided and nonzero gaps.

The fixture is the **actual original source writer** (PipingTools_Analysis 622edddc88d560f0228f4f19c3757c55ec352f67), with two 2000 mm A106-B pipes, OD114.3/WT6.02, steel7850 and fluid1000, isothermal20°C, zero pressures, no insulation, fixed root. Original applyNodeSupport REST_GUIDE at tip, rest negative zero and positive free, guide Y ±3 mm, friction zero. Source file SHA256 1a7d60f6c7da7aed204c1bbd56271267289741259510be3dd2950c8504784d74. Source solved from reopened UXML using spatial-frame-3d under three signed gravity/side acceleration controls. Oracle SHA256 48dfcf2ba24d956384ce65a537a3dfbfaf76fe96a297bffe7c9a72169a1f5b4b.

In an isolated native PCD *kernel capability test only*, the exact three independently specified face normals and clearances are supplied in the test, while the hard flags are explicitly removed. This compares actual original source vs existing native general contact engine and independent cantilever equations:

| lateral acceleration | tip Y | lateral force Y | vertical force Z | closed face |
|--|--:|--:|--:|--|
| 0 | 0 mm | 0 N | +357.283005 N | rest only |
| −1g | −3 mm | +271.150675 N | +357.283005 N | rest and negative-Y face |
| +1g | +3 mm | −271.150675 N | +357.283005 N | rest and positive-Y face |

All six signed displacement/reaction components of all three nodes and all three face modes/clearance/reactions match the original. No production handoff is qualified by this diagnostic. Next: bind and validate each original face through native PCD load cases and result UI with an explicit method-scope gate, preserving other method holds. Frictional and non-cardinal compound source laws remain unqualified. Not WT01/WT02 Benchmark1 acceptance; no default or code release changes.
