# SM02 isolated PTS ISO diagnostic bridge

This draft ports the transitive read-only PTS 3D Iso Draw solver registry
closure only. Source commits, fixture hashes and manifest are recorded in
src/vendors/pts-iso3d/README-VENDOR.md and tests/fixtures/pts-iso3d/README.md.
Existing PCD and SA method IDs, solver defaults, ordinary result renderers,
and project serialization are untouched.

## Internal interfaces and limits

- src/core/ptsIso3d/ptsIso3dApi.js is the one lazy import gate; registry
  introspection returns 13 registered IDs, but only spatial-frame-3d
  and contact-history are enabled in this SM02 diagnostic contract.
- Request schema sa-pts-iso-input/v1 accepts finite plain explicit canonical
  mm geometry, unique known node/member IDs, explicit material, OD/wall,
  density, fluid, insulation, elastic modulus, Poisson ratio, signed
  nodal load, thermal strain where enabled and recognized pressure basis.
  A scalar pressure may represent explicit zero only; nonzero pressure
  requires explicit internal/external pressures and axial basis. Conflicting
  scalar/structured pressure is refused. No automatic source graph conversion
  or forceRun validation override. Only bounded fixed/free and contact
  fixture inputs are accepted: unknown member effects, settings, junctions,
  catalog assumptions, additional source laws and adaptive settings require
  separate reviewed stages. Contact history steps are explicit fully resolved
  settings, not inherited guesses. The explicit curved-member path is
  bounded to the existing EB20 reference welding-elbow factor inputs.
- Diagnostic result sa-pts-iso-diagnostic-result/v1 retains the exact
  registry result (pipetools-solver-result/v2), status, diagnostic messages
  and sa-pts-iso-receipt/v1 with method, pin, schema version, unit contract,
  declared scope, canonical sorted-JSON SHA256 and NOT_ENGINEERING_RELEASE
  authority. The raw registry isQualified refers only to engine computation;
  the wrapper's engineeringQualified is always false. A worker scope claim
  is declared and unverified. No native reporting context can be set here.
- Worker task pts-iso-solver-diagnostic is explicit and lazy. Existing
  runInWorker inline fallback, abort and latest-run behavior apply; no
  normal calculation dispatch points at this task.
- src/3d-analysis/run/ptsIsoCalcDiagnostic.js is the actual host bridge for
  the presently bounded source-independent fixed-anchor straight-pipe
  weight diagnostic. It reads live native Calc, reuses the authored/source
  mechanics authority, rejects a source-bearing model (even if its native
  review is clear until the corresponding PTS law qualification), stale
  scope, current preview or implicit/contradictory support role and missing
  physical inputs; explicit elastic inputs are passed by caller. It preserves
  actual dry, fluid and insulation inputs and signed gravity without hidden
  force assumptions. It captures the native input snapshot, checks it again
  after the worker completes, and discards a stale/cancelled response. Only
  this host-side check labels the receipt HOST_CHECKED_DIAGNOSTIC_SNAPSHOT.
  The adapter never mutates or publishes native model results. It has no
  user-visible selector yet; later phases create explicitly qualified UI.
- Existing source HOLD cases (WT01, ASIM, BM1/PCF and unsupported authored
  laws) are not unlocked by adding a new engine. There is no solver-default
  change; component, contact, thermal/path, source-workspace and real model
  qualification remain separately gated.

## Reproduction

node --test tests/sketcher-sm02-pts-bridge.test.js

Actual Node worker thread invokes the same app methodWorker entry. Tests
exercise signed analytical cantilever equilibrium/displacement, independent
frozen EB20 1,368 checks, worker/inline parity and cancellation, malformed
input, custody/source HOLD, active source-independent weight mass/equilibrium,
no native result mutation or default changes, and stale input suppression.
These are migration diagnostics, not plant design authority.
