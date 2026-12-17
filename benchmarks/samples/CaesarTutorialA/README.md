# CAESAR II Tutorial A benchmark

In 3D Calc, choose **Samples → Vendor models → CAESAR II Tutorial A model** to open and run the model on the canvas. Select SUS or OPE in **Results → Support loads** to inspect node 35. The pump is named **PUMP-5** in Support loads and **Pump discharge** in Equipment Loads. The canvas uses the normal 3D Calc code stress results. Its support results use support-on-pipe signs.

Select the **SH-28** canvas tag to edit the hanger rate or preload. Open **Results → Support loads → Hangers** to compare the solved SUS/OPE loads and signed travel with the published hanger data. The **PUMP-5** canvas badge opens **Equipment Loads**, where the active SUS or OPE record compares all six global pump loads at node 5. The **Overlays → Loads** labels also open the corresponding result. The comparisons show the current model against the published baseline, including after a model edit.

In **Params → Code allowables → Sustained SIF multiplier**, choose **0.75** or **1.0**. The setting is saved with the model. On the canvas, member 5–10 reports 5.659 MPa (820.8 psi) in SUS at 0.75 and 7.242 MPa (1,050.4 psi) at 1.0. Both use the canvas tee model. The published comparison uses the vendor's directional tee factors and station recovery.

Choose **Samples → Benchmarks → CAESAR II Tutorial A** for the published station-by-station comparison. It runs independently, shows the report’s pipe-on-restraint signs, and leaves the current project open.

## Published basis

Use the Hexagon Applications Guide 15 Tutorial A figures. The results reproduce the guide's reported operating **W + D1 + T1 + P1 + H** and installed sustained **W + P1 + H** cases. Select them by load expression. The current guide's load editor also illustrates an alternate sustained case, and therefore uses different case numbers from the published report images. EXP uses the signed operating-minus-installed member forces.

- The documented geometry uses an 8-inch main, a 6-inch bypass, four long-radius elbows and two flanged valves. At the first bypass elbow the 0.45 in attachment is represented by moving the valve start 0.45 in beyond the elbow tangent and preserving the published valve length and the tee elevations. [System drawing](https://docs.hexagonppm.com/r/en-US/CAESAR-II-Applications-Guide/15/329479) · [Bypass dimensions](https://docs.hexagonppm.com/r/en-US/CAESAR-II-Applications-Guide/15/839743)
- Node 5 translation is +0.077 in Y and +0.046 in Z. Node 40 is +0.280 in Y and −0.100 in Z. These vectors follow the input pages and the output displacement table. The prescribed motions apply in OPE. [Pump nozzle input](https://docs.hexagonppm.com/r/en-US/CAESAR-II-Applications-Guide/15/839412) · [Vessel nozzle input](https://docs.hexagonppm.com/r/en-US/CAESAR-II-Applications-Guide/15/845885)
- The input figure supplies 29.5 million psi for the cold modulus and 0.292 for Poisson's ratio. The drawing supplies 0.003832 thermal strain. The installed hanger at node 28 uses 260 lbf/in and the reported 1,404 lbf preload. The +Y support at node 35 opens in operation. The signed comparison uses the pipe loads on the restraints and on the pump discharge nozzle. [Input figure](https://docs.hexagonppm.com/r/en-US/CAESAR-II-Applications-Guide/15/839412) · [Published reports](https://docs.hexagonppm.com/r/en-US/CAESAR-II-Applications-Guide/15/329485)
- Valve stiffness uses ten times the nominal wall. Valve gravity includes the listed dry body weight, straight-pipe contents and 1.75 times equivalent straight-pipe insulation. Pressure is represented by its membrane stress. PCD reports partial pressure coverage for this basis. [CAESAR rigid-element model](https://docs.hexagonppm.com/r/en-US/CAESAR-II-Users-Guide/Version-12/927201)

Code stresses are reconstructed from the solved member forces at the published stations. The comparison uses the published tee SIFs, legacy Appendix D elbow factors, full directional SIFs for the published SUS report, corroded SUS and nominal EXP sections, and the CAESAR effective bending section modulus at the 6-inch reduced branch. The reported EXP maximum is identified at node 10 on the header, so the comparison takes the larger result from its two header ends. [Stress equations](https://docs.hexagonppm.com/r/en-US/CAESAR-II-Quick-Reference/Version-12/1255622) · [Sustained multiplier options](https://docs.hexagonppm.com/r/ru-RU/CAESAR-II-Users-Guide/Version-12/335338) · [Effective section modulus](https://docs.hexagonppm.com/r/en-US/CAESAR-II-Users-Guide/Version-12/336490)

### Node 10 sustained stress investigation

The 5–10 member is a 24-inch vertical run, so gravity acts axially. The CAESAR II pump report gives FX = 22 lbf, FZ = −11 lbf, MX = −77.8 ft·lbf and MZ = 597.2 ft·lbf at node 5 in SUS. Transport the moments to node 10 by adding the shear times the 24-inch length. The full 1.996 in-plane and 2.328 out-of-plane SIFs give 1,006.1 psi bending on the corroded section, against 1,006.2 psi in the published member stress report. Applying 0.75 to the same factors gives 754.6 psi. The published report therefore uses the full SIF basis at this station. The original comparison applied 0.75 to the solved moments and reported 879.0 psi code stress. The corrected recovery gives 1,128.1 psi, 0.86% below the published 1,137.9 psi. The source report does not expose the original job’s configuration file. [Published reaction and stress figures](https://docs.hexagonppm.com/r/en-US/CAESAR-II-Applications-Guide/15/329485)

## PCD 8b12499 comparison

| Reported quantity | CAESAR II | 3D Calc |
| --- | ---: | ---: |
| Node 28 OPE DY, in | 0.7502 | 0.7502 |
| Node 28 OPE FY, lbf | −1,209 | −1,209.0 |
| Node 35 SUS FY, lbf | −740 | −739.7 |
| Node 35 OPE DY, in | 0.1323 | 0.1321 |
| Node 5 OPE MX, ft·lbf | −10,173.6 | −9,879.8 |
| Node 40 SUS stress, psi | 1,591.4 | 1,598.7 |
| Node 10 SUS stress at end of 5–10, psi | 1,137.9 | 1,128.1 |
| Node 25 SUS stress at end of 20–25, psi | 521.4 | 471.2 |
| Node 10 EXP header stress, psi | 16,004.9 | 15,669.8 |

Across the selected published rows, the largest translation difference is 0.01435 in at node 29. The largest pump force difference is 16.3 lbf, and the largest pump moment difference is 293.8 ft·lbf. The largest remaining SUS difference is 9.6% at the node 25 end of 20–25. The reported EXP header stress at node 10 differs by 2.1%. No general acceptance tolerance is assigned to this vendor comparison.
