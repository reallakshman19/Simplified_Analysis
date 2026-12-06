# Pipe Rack Formulas & Assumptions

- **Loop Order:** Expansion ordering by `I * delta` unless explicitly overridden via Smart Tier Fix (`loop_order = (NPS / 10) * (Temp_C / 240)`).
- **Anchor Expansion Span:** Symmetric mid-span loops default to `L_exp = 0.5 * anchorDistanceFt` (`expansionLengthFactor = 0.5`). For asymmetric continuous racks where the Excel basis (`Pipe Rack Load Calculation.xlsm` Note v) governs, set `expansionLengthFactor = 2/3` (`0.6667 * anchorDistanceFt`) or supply an explicit `expansionLengthFt`.
- **Span Screening:** Required loop leg `L_req_ft = sqrt(3 * E * OD * delta / (144 * S_allow)) * loopLengthMultiplier`.
- **Thermal Expansion Basis:** ASME B31.3 Table C-1 (`expansion_coefficients.json` / `dbUtils.js`) for both Carbon Steel and Austenitic Stainless Steel 18 Cr 8 Ni (`-325 °F` to `700 °F`).
- **Assumptions:**
  - Pipe rack loop sizing is a simplified loop-order and layout screening method.
  - MIST nozzle screening in `solvePipeRack` requires explicit `vendorLoads` and positive `nozzleAllowables`.
  - Detailed stress/nozzle qualification must be performed in dedicated stress software before final issue.
