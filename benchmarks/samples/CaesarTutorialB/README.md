# CAESAR II Tutorial B benchmark

In **3D Calc → Samples → Vendor models**, open **CAESAR II Tutorial B2 · flexible nozzle** or **CAESAR II Tutorial B3 · expansion loop**. Each loads an editable model and runs Beam-element FEA. Select **PUMP-5** for the nozzle loads or **SH-28** for the hanger settings. Use **Results → Support loads → Hangers** for the hanger comparison and **Support Reactions** to switch between SUS and OPE contact.

**Samples → Benchmarks → CAESAR II Tutorial B** solves all three original canvas samples independently and keeps the current project open. The comparison shows CAESAR II above 3D Calc. Pump results use global pipe-on-equipment sign and the node 5 reference point. Hanger and rest bearing loads are positive upward on the pipe. SUS means the installed weight/pressure/hanger case. OPE includes thermal strain and the pump and vessel movements.

## Input basis

- **B2** retains the Tutorial A routing. At node 40 it applies the published WRC 297 rates of 319,226 lbf/in along Z, 291,036 in·lbf/deg about X, and 58,665 in·lbf/deg about Y. X, Y and RZ stay rigid. Node 40's Properties shows the rates. The frame moves the spring bases with the prescribed vessel motion. [Published stiffnesses](https://docs.hexagonppm.com/r/ru-RU/CAESAR-II-Applications-Guide/Version-12/330500) · [Vessel motion setup](https://docs.hexagonppm.com/r/en-US/CAESAR-II-Applications-Guide/15/875473)
- **B3** retains those vessel flexibilities, grows the 30–35 run to 20 ft, and adds the 8 ft × 8 ft loop. The +Y rest moves from node 35 to the near elbow tangent at 33, and a second rest goes at 140. The pump stays anchored in both solved cases. The guide releases its Y restraint during vendor hanger sizing. The sample uses the selected hanger as an input to the frame. [CAESAR II redesign](https://docs.hexagonppm.com/r/en-US/CAESAR-II-Applications-Guide/Version-13/330792)
- The medium-travel Anvil rates are 200 lbf/in for B2 size 9 and 450 lbf/in for B3 size 12. B2's estimated 1,058 lbf zero-travel preload uses about 908 lbf from a weight-only sizing check with Y held at 28, plus 200 lbf/in × 0.75 in. B3 uses the reported 2,540 lbf cold setting as its zero-travel preload. At solved SUS displacement this gives 2,539.6 lbf. The inherited valve, gravity, and membrane-only pressure assumptions are documented with Tutorial A. [Anvil size 9](https://www.cooneybrothers.com/userfiles/documents/Anvil_0500173307_Catalog.pdf#page=164) · [Anvil size 12](https://www.cooneybrothers.com/userfiles/documents/Anvil_0500173307_Catalog.pdf#page=165) · [Published redesign results](https://docs.hexagonppm.com/r/ru-RU/CAESAR-II-Applications-Guide/Version-12/876989)

## Results with PCD 8b12499

| Quantity | CAESAR II A → B3 | 3D Calc A → B3 |
| --- | ---: | ---: |
| OPE pump FX, lbf | +814 → +136 | +809.4 → +137.0 |
| OPE pump FY, lbf | −1,556 → −206 | −1,558.1 → −206.1 |
| OPE pump FZ, lbf | −776 → −235 | −759.7 → −233.0 |
| OPE pump MX, ft·lbf | −10,173.6 → −2,755 | −9,879.8 → −2,703.6 |
| OPE pump MY, ft·lbf | −2,975.2 → −1,540 | −2,856.8 → −1,500.6 |
| OPE pump MZ, ft·lbf | −5,905.3 → +1,520 | −5,822.8 → +1,494.7 |
| SUS pump FY, lbf | −632 → +337 | −631.4 → +337.6 |
| OPE hanger, lbf | 1,209 → 2,202 | 1,209.0 → 2,202.0 |
| SUS hanger, lbf | 1,404 → 2,540 | 1,403.9 → 2,539.6 |

In A, node 35 opens in OPE by 0.1321 in (published 0.1323). B2 keeps the rest at node 35 in contact and 3D Calc gives about 129.5 lbf upward in OPE. The B2 hanger carries about 908.0 lbf in OPE versus 904 lbf published. In B3, the rest at 33 stays in contact and carries 951.6 lbf in OPE versus 781.6 lbf in SUS, consistent with the guide's reported increase. The additional rest at 140 also stays in contact in both computed cases. The comparison has no published contact load at 140.

For B2, the redesign summary attributes 747 lbf to the Z-force and about −300 ft·lbf to the Z-moment. The earlier prose identifies the 747 value as a moment. The benchmark uses the quantities identified in the redesign summary. The B3 OPE MZ reference uses +1,520 ft·lbf from the pump load table (the narrative gives +1,519). A dash in the comparison means the selected sources did not supply a usable reference. [Tutorial A results](https://docs.hexagonppm.com/r/en-US/CAESAR-II-Applications-Guide/15/329485) · [B2 results](https://docs.hexagonppm.com/r/en-US/CAESAR-II-Applications-Guide/Version-14/875660) · [B3 results](https://docs.hexagonppm.com/r/ru-RU/CAESAR-II-Applications-Guide/Version-12/876989)
