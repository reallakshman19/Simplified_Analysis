# Appendix S Example 2 in 3D Calc

Choose **3D Calc → Samples → Appendix S benchmark** to run S302 with pressure-corrected elbows and automatic hot SUS. The benchmark opens in a dialog while the current project stays open. Its comparison shows the published and calculated reactions and sustained stresses at the same locations.

In **3D Calc → Samples**, click **S302 lift-off** to load and run the geometry on the canvas. Select **OPE**, then open **Supports** in the right dock to see node 50 lift off. Click **S302 sustained 3**, select **SUS**, and open **Stress** to inspect the model with node 50’s restraint removed. Both canvas samples use standard Beam-element FEA settings. The **Appendix S benchmark** dialog gives the published comparison with Appendix S settings.

Run the comparison with the active pin and the isolated `d396b5d` app snapshot. Omit `--candidate` to run the active `8b12499` build alone. Add `--json` for the unrounded numerical results, contact states, residuals, and input digest.

```powershell
npm run benchmark:s302 -- --candidate .git/hr13-validation/phase4/candidate
```

## What is compared

- The geometry uses the printed SI dimensions in Figure S302.1 and Table S302.3. The model uses the inherited pipe, water, and insulation data, a 609.6 mm elbow radius, 3.18 mm corrosion allowance, 3.04 MPa operating pressure, and 3.8 mm/m thermal expansion. OPE includes weight and thermal expansion. Sustained condition 1 is empty and unpressurized, condition 2 is full and pressurized with node 50 present, and condition 3 uses the same weight and pressure with node 50 removed. Each sustained case excludes thermal loads. [ASME B31.3-2022 Appendix S table index](https://www.asme.org/getmedia/2d6bec7b-1177-4ee1-82ea-e5d5a86abab7/b31-3_2022_toc.pdf#page=14)
- The benchmark first solves equilibrium in OPE and checks that contact settled. Hot SUS releases the supports that lifted off and holds the remaining normal restraints without thermal strain or imposed movement. Sustained condition 2 retains the as-installed support state. The dialog and CLI use the same sequence on the fixed S302 inputs.
- The Appendix S benchmark uses two-way restraints at nodes 20 and 120, pressure-corrected B31J elbow factors, circular arc mass, and membrane pressure for stress with pressure elongation excluded from equilibrium. The CLI also compares standard 3D Calc elbow factors, tangent-intersection mass, and closed-end pressure extension. Both nodes 20 and 120 stayed active as rests in the standard calculation. [B31J welding elbow pressure correction](https://docs.bentley.com/LiveContent/web/AutoPIPE-v2026.0.1/Help/en/Topics/Codes/b31j_Welding_Elbow.html)
- Operating reactions follow the published load-on-support sign convention. The runner uses PCD's recovered member forces and stress factors to evaluate sustained stress at the nine published stations, including the elbow tangencies and midpoints. The app's stress grid shows the member envelope. For the membrane-only replay, PCD returns `PARTIAL` and leaves its utilization field empty. The benchmark compares the recovered stress directly with the published 127 MPa allowable.

## Results

`8b12499` and `d396b5d` returned identical reported solver states and values. Both reproduced node 50 bearing in the ambient and pressurized sustained cases, then lifting off in OPE with zero reaction. The released sustained case exceeded the allowable at node 50 on both pins.

| Published check | ASME | Standard 3D Calc | Appendix S settings |
| --- | ---: | ---: | ---: |
| OPE node 10 Fx, kN | −24.40 | −22.85 | −24.22 |
| OPE node 10 Fy, kN | −20.20 | −19.43 | −20.16 |
| OPE node 10 Mz, kN·m | −51.70 | −48.82 | −51.78 |
| OPE node 20 Fy, kN | −49.00 | −51.13 | −49.13 |
| OPE node 50 Fy, kN | 0 | 0 | 0 |
| SUS 2 node 50 reaction magnitude, kN | 26.30 | 25.90 | 26.32 |
| SUS 2 node 50 stress, MPa | 76.30 | 74.83 | 76.23 |
| SUS 3 node 50 bending moment, kN·m | 64.90 | 66.58 | 65.04 |
| SUS 3 node 50 stress, MPa | 128.00 | 129.98 | 128.01 |

The largest difference among the nonzero operating reaction components was 6.34% with standard settings and 0.72% with Appendix S settings. Across the nine sustained condition 3 stress stations, the largest differences were 11.29% and 1.26%, respectively. ASME's reported results are rounded averages from commercial software. The percentages describe this comparison.
