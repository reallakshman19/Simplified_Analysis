# ISO01: reviewed native source tapered reducer true 1× clearance

Original PipingTools_Analysis pin 622edddc88d560f0228f4f19c3757c55ec352f67. Actual original source writer and AUTO solve on an eight-node/seven-member U-route, including concentric 219.1×8.18 →168.3×7.11 mm reducer, two 125mm-radius bends, explicit anchor/guide and 20 mm insulation (25 mm OPE2/SUS2). Immutable source SHA a7f072d1a2b257c7f9e2495a27d0f3604fa040ba35787e056d6d4f2ee216acdd. Reproduce the exact source fixture and expected values with `scripts/replay-pts-taper-clearance.mjs`. This is an authored diagnostic control, **not WT02, not plant data**.

## Source AUTO vs actual separate native PCD worker

Straight flexible scope 5/7 physical pieces, two curved members explicitly excluded. Source and native case frames are PARTIAL from the explicit local-cylinder pressure screen; achieved signed physical movement and equilibrium independently checked by the existing native source host. Original section, exact unsplit source endpoints, actual taper recovery annuli, finite native translations/rotations, small rotation ≤0.05 rad and relative displacement ≤10% span are required. No substitute from ordinary load-case/code results. Drawn circular outside envelope uses explicit base insulation; deformed 1× uses case-specific signed node translations/rotations, sampled Hermite centreline and linearly varying taper envelope with maximum radius in each interval. This is the same bounded original clearance review method, not conical shell deformation or continuous-certified clearance. Source, input and separate review-result SHA-256 receipt; stale, cancelled, corrupt or unqualified input withheld. No model mutation.

| Case | S2/S6 drawn clearance (mm) | Native and original true 1× review (mm) |
|---|---:|---:|
| SUS | 66.300000 | 66.114609 |
| OPE1 | 66.300000 | 66.313238 |
| OPE2 | 66.300000 | 56.332164 |
| SUS2 | 66.300000 | 56.103573 |
| HYD | 66.300000 | 66.100056 |

Independent as-drawn 300 − (219.1 + 168.3)/2 − 2×20 = 66.3mm. All five meet the source comparison tolerance and are below the explicit 75mm review threshold. Changed OPE2/SUS2 25mm insulation on each body is correctly reflected only in the deformed selected case. 240 original signed node DOFs and 40 paired drawn/case clearance values match across five cases; source mass comparisons and existing equilibrium guards also pass. Incorrect taper recovery, endpoint, excess rotation, unsettled contact, missing member and stale result refuse. Curves, other bodies, steel and full hardware clearance, shell/junction stress and code remain HOLD.

UI: 3D Calc → Native project comparison → review actual flexible source route → optional true 1× straight taper/pipe clearance, enter explicit mm, confirm, review then Run. Scope count, each pair, drawn vs moved, excluded members and receipt visible. Ordinary Run, source, and solver defaults unchanged. Browser journey authored.
