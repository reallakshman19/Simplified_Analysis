# ASME B31.3-2022 Appendix S Example 1

In **3D Calc → Samples**, select **S301 model** to open the example geometry on the canvas with the usual 3D Calc settings. Select **S301 benchmark** for the standalone results against the Appendix S reference. The benchmark uses the fixed reference model and leaves the open project intact.

The model uses the printed SI dimensions and loads in Fig. S301.1 and Tables S301.1, S301.3.1, and S301.3.2. The benchmark uses +Y up, bilateral Y at node 20, physical elbow arc mass, pressure-corrected B31J elbows, and a pressure-membrane basis that excludes pressure elongation in frame equilibrium. OPE and SUS share pressure stiffness, weight and restraint so the signed difference in section forces isolates the thermal range. SUS follows Table S301.6’s unsigned structural axial force plus membrane pressure force on the corroded section. EXP uses the nominal section. Stress rows refer to the published stations, including elbow tangent ends and arc midpoints. The reaction rows use pipe load on the restraint.

The reference tables average commercial program results and include rounded values. Use absolute millimetre differences for operating movements, particularly when the reference is close to zero. The 47 reference checks cover operating reactions and movements, SUS, and EXP. The PCD `PARTIAL` assessment on the membrane-only frame is shown separately from the station comparison.

```powershell
npm run benchmark:s301
npm run benchmark:s301 -- --candidate .git/hr13-validation/phase4/candidate
```

Add `--json` for numerical results with input SHA-256 and solver pin. The candidate command uses the locally staged PCD `d396b5d` snapshot from Phase 4. The installed PCD `8b12499` is the default. The official [ASME B31.3-2022 table of contents](https://www.asme.org/getmedia/2d6bec7b-1177-4ee1-82ea-e5d5a86abab7/b31-3_2022_toc.pdf#page=14) indexes the S301 reference tables.
