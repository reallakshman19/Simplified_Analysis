# ISO08: reviewed rotational local-solid integration and S84/S41 controls

Source PipingTools_Analysis pin 622edddc88d560f0228f4f19c3757c55ec352f67. The isolated local-solid Q4/harmonic solver is the **existing source-pinned migrated kernel**, not a second independently implemented FE solver. Its achieved member forces are supplied by the independently pinned native PCD case solver. No kernel or default changed.

## Retained original qualification controls

- S84 original suggested rotational taper pressure control: actual migrated 23.350451 MPa; frozen independent quadratic-triangle P2 target 24.119827 MPa, error −3.19%, within original 5%; reversed ends match. Mesh change 2.264660%.
- S41 original signed loads: uniform 219.635071 MPa / tangential 219.925174 MPa versus original frozen 220.616057 / 220.895763 MPa targets; both remain above the original 219 MPa reference. This is **not a code pass**. No tolerance/inputs changed, references reproduced from original source gate (not independently solved licensed or new P2 model).

## Actual native source frame → reviewed local-solid result

Source original authored U-route input a7f072d1a2b257c7f9e2495a27d0f3604fa040ba35787e056d6d4f2ee216acdd. Run `scripts/replay-pts-reviewed-local-solid.mjs` to generate exact separate original source AUTO profile variant and oracle; base source unchanged. A separately reviewed **explicit linear equivalent rotational profile**, 219.1×8.18 to 168.3×7.11 mm, actual length 152 mm, 8×24 initial grid, ν=.3, never represents measured vendor contour. Only exact original supported concentric taper and named case may run. Original and native actual OPE1 signed 12-end forces plus coarse/fine/peak and two shear-mode results match. Envelope peak 40.388019 MPa; mesh change **5.319711%** remains HOLD (>5%), uniform fine peak 37.265159 MPa, tangential fine peak 40.388019 MPa. Retain the existing larger source peak and warning; no lower interpolation or acceptance relabel.

UI in Native project comparison: review exact flexible source, enable rotational local-solid screen, choose exact reducer/case, explicitly stage labelled linear profile or enter a documented reviewed profile JSON. Confirm and preview before Run. Separate worker receives actual native element pressure, both signed end wrenches, full distributed polynomial and section samples; exact profile endpoint annuli and finite explicit data checked. Worker source engine pin and local-input hash recorded separately from original source/native input hash. Stale, missing, malformed, unsupported or excessive mesh requests fail closed. The ordinary source calculation, eccentricity, actual vendor contour/junction/weld, full local shell/code qualification remain HOLD. Browser journey authored.

## Inherited #185 browser correction

Both original #185 actual browser logs reached the solved planar/normal marker and Delete protection but failed when the floating Clear peak focus control was intercepted by the existing viewport toolbar. This candidate puts that control into the normal-flow review panel, without changing the existing browser journey assertions or numerical tolerances. The original red jobs remain history; hosted successor verification pending.
