# EF24 Actual source-bound idealized W+H reference

Separate diagnostic UI: original source remains explicitly blocked from
production Calc. Verify original CII bytes, reconstruct original elbow
group by explicit review, confirm source-bound constant-effort hanger report,
review all original body weights and signed zero-gap reference restraints.
The diagnostic reconstructs the exact reviewed working geometry from original
source evidence and checks native radius pointers, finite member dimensions,
cold elastic constants, density, source element coverage, rigid ownership,
and exact review receipts. Changed geometry, stale receipt, unsupported
fittings and unresolved materials are refused. Scope is at most 200 nodes
and 300 members and one native connected pipe component.

The user explicitly chooses a loop tolerance up to 0.02 mm, the 1.0 or 1.75
equivalent-pipe rigid insulation scale, and accepts the mechanical idealizations:
ideal rigid links, centered rigid COG, equivalent annular fluid and insulation
weight, explicit zero-weight construction elements, unit elbow flexibility
and stress factors, and OLET centerline annular legs. No thermal, pressure,
finite stiffness equivalence, positive friction or code-stress inference.
The scale is a visible reference choice, not a claimed verified source-specific
insulation setting. Native input values and effective idealizations remain
separate in the receipt. For source rigid weight/fluid conventions see
[Hexagon rigid weight](https://docs.hexagonppm.com/r/en-US/CAESAR-II-Users-Guide/Version-12/335041)
and [fluid weight](https://docs.hexagonali.com/r/en-US/CAESAR-II-Users-Guide/Version-13/335602).

Preview lists native owner, mapped physical type, length and dry/fluid/
insulation weights. The reference uses the unchanged pinned PTS engine and
exports exact input SHA-256, full signed node/contact/component/rigid results,
mass ledger and independent gravity balance. It only shows a calculated
reference when contact convergence, complete mass, finite signed outputs,
force and moment equilibrium, and independently calculated vertical reaction
pass. Force threshold is 1e-6 times weight scale; moment threshold uses that
force times model span, with a 0.001 floor on mixed-unit free residual. The
reference is not a production solve, code or plant engineering approval.

The synthetic source-envelope cantilever has closed-form mass and signed
root force/moment checks, explicit stale/tamper refusals and complete native
project archive replay. Hosted Chromium tests the actual rendered UI, exported
Blob and actual file bytes; local nonstandard headless Chromium may cancel its
Playwright-managed file save, so local test verifies the outgoing file bytes
and filename independently. A separate actual Chrome automation can save the
file normally. Source models and proprietary receipts are not published.
