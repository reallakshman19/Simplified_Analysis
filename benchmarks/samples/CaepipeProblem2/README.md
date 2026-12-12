# CAEPIPE Problem 2 benchmark

Open **3D Calc → Samples → Vendor models → CAEPIPE Problem 2 model** for the editable canvas. The pump suction marker at 50 opens Equipment Loads. Hanger markers at 20B and 115B open their settings. Select the 40–45 reducer to inspect its outlet section, or a pipe past node 105 to see the hot-branch operating inputs.

Open **Samples → Benchmarks → CAEPIPE Problem 2** for the 317 published comparisons. The dialog solves the original sample in a worker and preserves the current project. It shows movements, pump and vessel nozzle loads, anchor and hanger loads, selected member-end forces and moments, and flange bending.

## Source and input basis

- Use the Sample2 report dated June 23, 2021, CAEPIPE 10.40. The worksheet geometry and appendixed report come from the same PDF. The current tutorial website contains later geometry revisions. Page links below use the PDF page counter. [SST Problem 2 tutorial PDF](https://wayplant.com/wp-content/uploads/2022/06/ModelingResultsTutorial2.pdf#page=4) · [Report table of contents](https://wayplant.com/wp-content/uploads/2022/06/ModelingResultsTutorial2.pdf#page=55)
- Use Y-up, A312 TP316 at the 21.11 °C reference temperature, 195,122 MPa modulus, 0.3 Poisson's ratio, 8,027 kg/m³ metal, contents at specific gravity 0.1, and 65 mm of insulation at 176.2 kg/m³. The mean thermal coefficient is interpolated for the 185 °C header and uses the listed value at 260 °C after the branch valve. The two operating pressures are 10 and 32 bar(g). The published report disables Bourdon effect and pressure correction for elbows. [Material table](https://wayplant.com/wp-content/uploads/2022/06/ModelingResultsTutorial2.pdf#page=10) · [Analysis options](https://wayplant.com/wp-content/uploads/2022/06/ModelingResultsTutorial2.pdf#page=57)
- Model the five elbow arcs at the published tangent stations with their reported B31J factors. Model the valves with the listed dry masses, three times nominal wall at constant bore and the 1.75 insulation multiplier. Flanges add point mass at the reported stations. PCD integrates the stiffness of the tapered reducer. CAEPIPE uses average OD and wall for stiffness and weight. The three tee legs use explicit directional stiffnesses. [CAEPIPE valve mechanics](https://docs.sstcae.com/tech_manual/valve.htm) · [Reducer mechanics](https://docs.sstcae.com/tech_manual/reducer.htm) · [CAEPIPE branch flexibility](https://wayplant.com/wp-content/uploads/2022/06/CAEPIPE_Code_Compliance_Manual.pdf#page=164)
- Apply the printed vessel-nozzle rates at node 5 in global X, RY and RZ. The vessel axis is global Z. Model the pump suction at node 50 and the branch termination at 125 as rigid anchors. The two hanger rates and zero-travel preloads are from the vendor report. Hanger loads and movements are compared after solving with those presets. [Vessel nozzle stiffness](https://wayplant.com/wp-content/uploads/2022/06/ModelingResultsTutorial2.pdf#page=17) · [Hanger report](https://wayplant.com/wp-content/uploads/2022/06/ModelingResultsTutorial2.pdf#page=58)

## Comparison on PCD 8b12499

| OPE result | CAEPIPE | 3D Calc |
| --- | ---: | ---: |
| Node 105 DX, mm | −0.897 | −0.941 |
| Node 45 RZ, deg | −0.0440 | −0.0421 |
| Hanger 20B upward load, N | 13,200 | 13,202.0 |
| Hanger 115B upward load, N | 5,420 | 5,402.9 |
| Pump FX, N | 2,967 | 2,984.5 |
| Pump FY, N | −5,270 | −5,299.5 |
| Pump FZ, N | 1,168 | 1,177.0 |
| Pump MX, N·m | −5,457 | −5,511.0 |
| Pump MY, N·m | −8,480 | −8,502.5 |
| Pump MZ, N·m | −1,652 | −1,584.6 |
| Flange 25 bending, N·m | 8,488 | 8,503.7 |
| Flange 105 bending, N·m | 4,017 | 4,001.1 |

Use the **global Loads on Anchors** report for the pump comparison. The CAEPIPE API 610 report uses equipment axes. The vessel nozzle report is transformed into global axes using the nozzle and vessel directions. The member comparison uses global actions on each member end. Flange bending is the magnitude of the two local bending components at the flange station. [Operating reactions](https://wayplant.com/wp-content/uploads/2022/06/ModelingResultsTutorial2.pdf#page=70) · [Member loads](https://wayplant.com/wp-content/uploads/2022/06/ModelingResultsTutorial2.pdf#page=72) · [Operating movements](https://wayplant.com/wp-content/uploads/2022/06/ModelingResultsTutorial2.pdf#page=73)

## Pump MZ investigation

Pipe 45–50 is parallel to global Z, so pump MZ is its torsion. Using the published node 45 RZ of −0.0440° and the 8-inch pipe's torsional stiffness gives −1,656.0 N·m, within 4 N·m of the published −1,652 N·m. The original frame's −0.02514° accounted for its −946.0 N·m result. The moment recovered from the pipe end balanced the pump reaction. Refining the elbow mesh from 5° to 2.5° changed MZ by 0.15 N·m. [Operating pipe-end loads](https://wayplant.com/wp-content/uploads/2022/06/ModelingResultsTutorial2.pdf#page=72) · [Nodal rotations](https://wayplant.com/wp-content/uploads/2022/06/ModelingResultsTutorial2.pdf#page=73)

The original fixture modeled the three tee legs as uniform pipe. At node 35 the fixture's branch-end MZ was +4,350.9 N·m versus +5,530 N·m in CAEPIPE. The 2.44 in the vendor report is the branch **out-of-plane bending** factor. The reported rotations are nearly continuous on the run and in the branch's other two rotational directions. At the branch the out-of-plane rotation changes by about 0.045°, a much smaller change than an ordinary 1,400 mm pipe would show under the published end moments. [Branch-end factors](https://wayplant.com/wp-content/uploads/2022/06/ModelingResultsTutorial2.pdf#page=71) · [Nodal rotations](https://wayplant.com/wp-content/uploads/2022/06/ModelingResultsTutorial2.pdf#page=73)

The fixture represents the published branch factor with a beam of equivalent bending stiffness. It uses B31J's moment–rotation stiffness EI/(k·d) and maps it to a sectional EI over the first branch leg, with mean diameter d = 161.158 mm. The other observed near-rigid directions use 1,000 times their nominal rotational sectional stiffness. Axial stiffness and thermal strain retain the pipe basis. Varying the multiplier from 100 to 10,000 changed pump MZ by less than 1 N·m. The tutorial figures do not provide the full vendor tee stiffness matrix. The equivalent beams approximate the vendor's end-flexibility implementation. [CAEPIPE equivalent leg stiffnesses](https://wayplant.com/wp-content/uploads/2022/06/CAEPIPE_Code_Compliance_Manual.pdf#page=164) · [B31J moment–rotation relations](https://wayplant.com/wp-content/uploads/2022/06/CAEPIPE_Code_Compliance_Manual.pdf#page=176)

Pump MZ is now 67.4 N·m (4.1%) below the published magnitude, down from a 706.0 N·m (42.7%) gap. The largest compared translation difference is 0.382 mm at node 115A DY. The node 105 DX reference was separately corrected to −0.897 mm from the published displacement table. The pinned PCD solver and its pump reaction recovery were verified without modifying the vendor package.

The benchmark covers the published static SUS and OPE frame results. B31.1 stress, API 610 qualification, wind, seismic and modal results are outside this comparison.
