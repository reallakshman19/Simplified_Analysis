# ISO08B.4 — exact original PTS concentric reducer source mass and physical gravity ledger

Original PipingTools_Analysis pin 622edddc88d560f0228f4f19c3757c55ec352f67. Actual original ISO placement planner and UXML writer with synthetic RED4x2-M3 catalogue row, 120 mm concentric taper between 114.3/6.02 and 60.3/3.91 mm pipes, explicitly declared installed dry mass 3 kg, adjacent exact 940 mm pipes, six-DOF anchor, A106-B, density 7850 kg/m³, fluid 1000 kg/m³, insulation absent, isothermal 20°C and explicitly zero internal/external pressure. Frozen original UXML SHA256 490beaddcf45a5359409fa5d40a3727733b4ad5609cb21ab5f740c4adcd3964d and actual original signed node/mechanical result JSON SHA256 44c89a3bc13dd9e24324157aab48c1c2d70c105d6953d1a179f9ba9cfb9114d8.

Original source spatial solver returns PARTIAL, not CALCULATED: pressure extension/local fitting code evaluation is not qualified. Before correction, native uniform cylindrical interpolation produced gravity 322.544169548 N, root My -241.012588872 Nm and free end z -0.452897140 mm. Corrected explicit source-member case reproduces original source with tapered geometry and fluid/insulation mass integration:
- total mass 33.5593744954672 kg, W 329.105039895973 N (source 329.105039895972);
- root My -247.502264252972 Nm (source -247.502264252999);
- free end z -0.479656706163037 mm (source -0.479656706163077);
- all four nodes, six signed displacement DOFs, source pressure/local code PARTIAL disposition preserved.
- taper contents 0.583640772919 kg, body 3 kg once, combined 3.583640772919 kg. Independent exact bore integration uses d(t)=d0+(d1-d0)t, mean bore-square d0²+d0k+k²/3 and centroid fraction (d0²/2+2d0k/3+k²/4)/mean. Source body dry centroid at midpoint.

The input adapter checks original owner port IDs/direction/connectivity, exact installed length and matching adjacent sections, explicit source case/material/process and dry body. Missing mass, eccentric geometry, conflicting length/outlet, nonzero pressure and stale live source properties are not substituted. This exact opt-in source member path does not change default solver or CAESAR qualification. Source receipt is shown in Engineering Table, 3D Calc and JSON/Markdown reports. Reducer local code ratio is excluded; overall ratio withheld in partial coverage rather than implying a pass.

Physical source gravity ledger reconciles actual compiled elbow arc, tee-arm and tapered reducer masses to the solver-known total; drawn-route rows remain distinguishable when geometry differs. No false gravity warning from a schematic elbow drawing. Partial reactions remain null for full assessed quantity, with separate signed known mechanical reaction available. This is a bounded gravity-mechanics comparison, not pressure-extension, local shell, thermal, fatigue or arbitrary geometry qualification.

Focused suites 47/47 before the support summary addition; final 42/42 focused source elbow/tee/reducer, load case/contact and directed input tests after physical gravity ledger addition. Further full/hosted checks recorded separately. No merge, release, deployment or solver default changes.
