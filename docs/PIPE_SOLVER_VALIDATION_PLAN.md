# Pipe Solver implementation and validation plan

Validate the live Pipe Solver workflows with repeatable **[SIMULATED]** screening fixtures. Keep the imported project geometry, saved settings, and report history available when leaving mock mode.

## Review order

1. **Geometry and input handoffs.** Review canonical connectivity, PCF and PCFX units and round trips, and transfers from Viewer and Sketcher. Verify that invalid or disconnected routes surface a diagnostic.
2. **Solver and reporting safeguards.** Review section and material validation, support loads, rack layout and nozzle guards, result freshness, and immutable report revisions. Mock runs may be saved as draft evidence.
3. **Pipe Solver controls.** Verify Load mock on Workspace, 2D Solver, Pipe Rack Calc, Config & DB, and Debug Steps. (The 3D Solver sub-tab was retired in S9b: its projects open in 3D Calc, and its four fixtures open from the 3D Calc mock bar; see `e2e/3d-calc-former-3d-solver.spec.js`.) Solver mocks populate inputs and wait for Run. A methodology change invalidates previous results, and Return to project restores the prior inputs and report state.
4. **Configuration matrix.** Run L, Z, and U-loop in 2D, and standalone and nested rack loops under Guided Cantilever and Simp. 2D Bundle Equations. Verify the Workspace package round trip, the five Config & DB lookups, and the methodology and run ID captured by Debug Steps.

## Validation and acceptance

- Run `npm run benchmark:pipe-solver` for 16 primary browser cases, 12 regression cases, and 18 independent numerical comparisons. The 18 numerical comparisons still include the four 3D Solver fixtures, which the 3D Calc lumped route runs; `tests/lumped-route-parity.test.js` pins them through 3D Calc. Expected rejections include overstress, invalid loop dimensions, and missing or over-limit nozzle loads.
- Run `npm run benchmark:tabs` to refresh recorded qualification and check the existing engineering benchmarks. Missing, skipped, or failed required cases prevent Pipe Solver qualification.
- Run `npm run check:full`, the existing functional and Reports browser workflows, and `npm run build`. Review the case matrix before marking the draft ready.

The [validation record](../reports/pipe-solver-validation.md) and [JSON evidence](../reports/pipe-solver-validation.json) contain the tested source digest, fixture inputs, expected and actual outputs, and solver verdicts. The comparisons cover simulated screening inputs.
