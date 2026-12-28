# ISO01 — verified native rigid body 1× physical clearance

Original PTS source pin `622edddc88d560f0228f4f19c3757c55ec352f67`, independent native PCD `1cd0a91ee33e0b48cade8ce398b3bac1bc701e19` unchanged. Source original example authored a flange and separate anchored adjacent straight line, exact source writer/reopened AUTO. UXML SHA-256 `0e001f145725792ceb675e6901b1d24958930f01af00717cc73a7baac7aa1eb4`. Carbon Steel repository screening grade used on both sides; **explicit synthetic** 220 mm maximum circular flange OD declared for clearance only, NOT actual flange vendor dimensions or WT02.

Actual native settled rigid link produces endpoint IDs, physical points and full signed six DOFs. The review receipt verifies exact unsplit body, same actual solver and source port identity, endpoint coordinates and rigid kinematics (`uB-uA=theta×(B-A)`, equal rotations, ≤0.05 rad small-rotation bound). No generated/meshed/offset substitute. Current case input receipt and mapped node motion must match actual native rigid receipt, not a code-case result or guessed chord. Without verified receipt, deformed coverage stays unavailable even when an explicit outside envelope is known.

Existing exact verified flange max-OD cylinder can use this native evidence. Source rigid body without a known envelope requires explicit documented maximum body OD, no smaller than verified source pipe OD, and exact source-owner/ports review bound to the original source record and physical points. UI Results Review → 3D clearance → select source body → explicit source rigid body maximum OD review. This separate ephemeral diagnostic review neither changes the analyzed model nor assumes missing body, valve handwheel or steel geometry. Source envelope references are not certified. Unknown/stale/invalid review and missing or altered rigid receipt cannot be used; bare OD remains explicit, schematic cutback corner still held.

## Original source vs native actual solved comparison

| Quantity | Original source AUTO | Native 3D Calc |
|---|---:|---:|
| Body/adjacent line as drawn gap | 2.000000000 mm | 2.000000000 mm |
| Body/adjacent line deformed true 1× gap | 1.754985394 mm | 1.754985394 mm |
| Required | 10 mm | 10 mm |
| State | Existing below clearance | Existing below clearance |
| Coverage as drawn / 1× | 4/4; 4/4 | 4/4; 4/4 |

All 36 signed original node DOFs match actual source oracle within 1e-7 absolute; signed gap within 1e-8 mm. When the body review or rigid movement evidence is unavailable, native 1× coverage remains 3/4, not false-pass. Replays: `node scripts/replay-pts-rigid-clearance.mjs ../pts-audit`, `node --test tests/sketcher-iso01-rigid-clearance.test.js`. Actual live source UXML Sketcher→reviewed case profile→native Calc→Results Review and source hash in oracle. Browser journey authored. Physical steel/shoe hardware, noncircular body detail, conical reducer/local shells, large nonlinear rotation and engineering certification not established.

## #178 hosted browser successor correction

Actual hosted browser regression #178 had two deterministic failed assertions, retained as failed in its historical CI. New row fixture reused one aliased properties object through both segments: its in-place assignment accidentally gave both the same line. Successor constructs distinct committed properties with RUN-A/RUN-B, explicitly checks both row lines before testing missing line-owner refusal; no production guard or acceptance tolerance changed. Older readiness browser assertion still expected INPUT_READY for authored sharp corner despite the new visible warning. Now asserts REVIEW and exact FITTING_CORNER_REVIEW; same actual Calc handoff and stale-result refusal continues. These corrections must pass hosted CI before calling the browser workflows verified.
