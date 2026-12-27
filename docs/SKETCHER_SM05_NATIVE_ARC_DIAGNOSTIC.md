# SM05 bounded native circular physical-force / pressure diagnostic foundation

Baseline: Simplified_Analysis SM02 local 3a70d2043d6631cd8f5e9b4804a62fd5d931c419. Pinned PTS source 622edddc88d560f0228f4f19c3757c55ec352f67; unchanged engine bytes. Separate task `pts-iso-native-physical-arc-diagnostic` invokes a strict pure host validation wrapper around the SM02 `spatial-frame-3d` diagnostic path. No change to existing task resolution, defaults, Calc snapshot projection, UI release or engineering qualification.

## Contract and bounds

- Input is the existing canonical `sa-pts-iso-input/v1` plain-data request. Scope must be REFERENCE_FIXTURE or INDEPENDENT_DIAGNOSTIC. Imported-source/Calc scope is refused; no source repair, HOLD bypass, copied or inferred source engineering properties.
- One circular ELBOW or BEND from anchor to free end, exactly two distinct nodes, explicit millimetres, signed ±90-degree arc with center, unit normal, sweep and radius consistent with endpoints. Radius > OD/2, D/t ≤ 100, positive nominal wall, explicit isotropic elastic properties and declared metal/fluid/insulation densities. No chord approximation, guessed OD/wall/material/thermal/SIF or external effects.
- Explicit pinned B31J2017_WELDING_90 method, STANDARD_165 and YES/NO pressure correction required; runtime verifies actual emitted positive directional factors and native formulation, not approval of the code method. No correction with nonzero external pressure, no external-dominant pressure/collapse, no thermal, contacts, eccentric fittings, rigid offsets, branch/junction loads or additional settings; these remain separately qualified or withheld.
- All six signed tip wrench components explicit, declared acceleration, pressure with explicit nonnegative internal/external MPa (common gauge datum) and OPEN_END or CLOSED_END_EXTENSION. Closed-end extension is a cylinder constitutive strain/membrane basis, not a silently applied terminal thrust. No terminal-pressure force ownership claim.
- On success, a receipt is inherited from the actual validated pinned run, including canonical SHA, declared scope and diagnostic-only authority. Result exposes physical member/curve, physical developed stations, directional factors, signed force/moment extrema and root reaction, pressure extension and nominal combined cylinder+frame stress fibers, mass/COG reconciliation, never a code checking status. Both extrema and pressure peak explicitly retain `certifiedBound:false`. Numeric curve/stress evidence withheld if recovered formulation, factors, geometry/pressure, mass or signed station evidence is incomplete.
- Invalid input returns NOT_QUALIFIED and no calculation payload. No engineering release, collapse, elbow shell stress, code acceptance, fatigue, nonlinear history, arbitrary 3D plant or production native model claim. Legacy PCD/PTS paths are unchanged.

## Independent evidence

`node --test tests/sketcher-sm05-native-physical-arc.test.js`: 29/29.
The standalone analytical reference `tests/fixtures/sm05/nativeArcReference.js` imports no solver: uniform-annulus A/I/Z, exact circular developed length and COG, signed tip virtual-work expressions, Hooke strain with Lamé hoop/radial stress, inner/outer ± bending-fiber VM and explicit reference directional coefficient. No fitted tolerance or candidate-derived numeric expectation.

- 24 signed pressure/moment tests (0/2/4 MPa × open/closed × ±240000 Nmm × positive/negative sweep), expected motions/reactions, true geometry/section and mass/COG, strain/VM and signed min/max bending. Each uses actual pinned solver path through the strict gate.
- 2 extra cases nonzero external pressure (4/1 MPa) and a smaller radius (200 mm) with explicit pressure correction YES, separately.
- Independent tip force [-600,800,0] N: anchor [600,-800,0,0,0,-1400000] N/Nmm, true centerline cut-force/moment and signed axial and bending extrema.
- Fluid + insulation and gravity: independently computed mass sum and signed anchor reactions/moments using circular COG.
- 20 malformed/unsupported/source-HOLD requests refused without receipt/numeric payload.
- Actual application worker entry (Node Worker harness) success parity and refusal parity. In-browser UI is not part of this foundation.

The broader root baseline (54 PTS staged/source fixtures and 12 native arc pressure loops) remains separate. This foundation does not promote rigid valves/flanges/reducers/tee junctions or advanced physical-flexibility solver methods into the existing adapter allowlist.

## Host/desktop integration preparation

`reviewNativeArcCalc` and `runPtsCalcNativeArc` require a retained full source-independent native archive, exact live member ID and ordered ports, unchanged port positions and explicit catalogue circular pose (CATALOGUE_CENTER_TO_END with exact radius, center, radial vectors and signed oriented normal). Native Sketcher corner representations without physical arc and imported/edited/translated source poses are refused; no chord inference. Exact archive text and SHA-256 are separately bound because ordinary snapshots omit source-independent archives. Upstream revision, axis, exact anchor/free law and current explicit material/mass/dimensions checked; a nonzero catalogue/owner body mass or unsupported effect is withheld. The archive's exact SHA and port IDs/coordinates are attached to the diagnostic receipt; state/archive/settings changes cancel or suppress numeric results. No native results are mutated.

`PtsNativeArcDiagnosticPanel.jsx` offers explicit blank fields for all pressure, elastic and signed acceleration/wrench components, explicit pressure basis and yes/no correction, review checkbox, isolated worker with cancellation, signed stations and the receipt. Integrate the panel as a separate Calc floating diagnostic opened by button named "Native arc diagnostic" (no edits to shared AnalysisTab in this preparation commit). Desktop browser spec `e2e/sketcher-sm05-native-arc.spec.js` is prepared for the combined SM04+SM05 candidate after integration. Browser status not verified until it is mounted and the spec actually executes. This remains a bounded independent diagnostic, not a production modelling feature or change to a native solver default.

Host acceptance: 6/6 focused tests (actual application worker; twelve unsupported/stale/forged geometry conditions; explicit review refusal; archive-only mutation; real WT01 and staged ASIM source refusal before worker; wrong-worker input SHA refusal). Combined unchanged SM02 + core SM05 38/38. The browser spec is prepared but not yet executed or claimed.
