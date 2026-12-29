# SM06: bounded structural modal and directional spectrum diagnostic

This independent diagnostic module is intentionally not registered in the native
Sketcher/Calc paths or the existing SM02 worker/adapter method list. Neither
legacy solver selection nor solver defaults are changed. No source-bound model
authority is granted; there is no source-projection, engineering qualification,
design acceptance, seismic compliance, or release claim.

## Input and scope

`src/core/ptsIso3d/ptsIsoDynamicDiagnostic.js` runs the pinned SM02 isolated PTS
engine for explicitly requested `modal-frame-3d` or `response-spectrum-3d` under
`sa-pts-iso-dynamic/v1`. Only independent reference/diagnostic scopes, canonical
mm tree geometry (65 nodes/64 straight elastic PIPE/TUBE members), fixed anchors
and free nodes, positive explicit section/elastic and mass properties, and zero
acceleration, pressure and disabled thermal effects are accepted. No arbitrary
source projections, contacts, curved components, cycles, disconnected paths,
preload or prestress. The mass assumption must explicitly be consistent
Euler–Bernoulli distributed mass plus a list of translational kg point masses;
an empty list means none. Modes 1–12, explicit dense or sparse algorithm,
residual ≤1e-7 and Rayleigh closure within 1e-6 relative.

Directional pseudo-acceleration requires X/Y/Z, SRSS or CQC, damping ratio,
strictly ascending explicit period-vs-acceleration points in seconds and mm/s²,
and source text. No default site, damping, ordinate or combination. All selected
mode periods must be covered; no extrapolation. The copied numerical kernel
provides component-wise absolute displacement/member-end force envelopes, not
simultaneous signed load sets. The diagnostic additionally retains signed modal
displacement contributions proportional to participation × Sa / eigenvalue.
SRSS/CQC are scalar component envelopes; there is no directional or load-case
combination and no missing-mass correction. Effective mass fractions are
reported relative to total physical model mass, not interpreted as a regulatory
participating-mass acceptance metric.

Receipts contain exact engine pin, SHA-256 of canonical input, status, modal
energy/mass/Rayleigh/residual data, coordination and mass fractions, mode shapes,
and spectrum coverage. Runtime independent MAC is explicitly NOT_EVALUATED:
the independent benchmark suite, not runtime self-comparison, evaluates the
subspace. The asynchronous adapter snapshots before import and supports stale
hash predicate and cancellation checks before/after synchronous kernel work.
It does not claim to interrupt a synchronous kernel mid-execution; a future
worker integration must enforce actual lifecycle and no publication of stale output.

## Independent tests

`node --test tests/pts-iso-dynamic-sm06.test.mjs`:
- Ten cases (4/8/16/32/64 elements, 0/5/10/20/40 kg tip mass), independent
  continuous cantilever transcendental roots and analytical cross section mass.
  Thirty repeated transverse bending eigenspaces, frequency tolerance bounded
  by discretization, two-dimensional projected subspace MAC ≥0.98, twelve
  mode energy/Rayleigh and eigen-residual checks per case.
- One-member axial analytical consistent-mass eigenfrequency, pseudo-static
  displacement/end force and effective mass (75% physical mass); explicit
  piecewise interpolation at the analytically derived axial period.
- Signed CQC independent recombination of modal displacement contributions,
  including opposite signs; output retained as absolute envelope.
- Sixteen negative mutations; missing spectrum, source/damping/mass, source
  scope, supports, HOLD, disconnected geometry, contacts, malformed masses,
  uncovered modes, invalid count and nonzero pressure all withhold output.
- Stale-before/after-run predicate, pre-cancelled request and immutable input
  digest under caller edits.

The preexisting source-vs-staged modal comparison found exact frequency/mass
parity with legacy; legacy lacked 120 energy/Rayleigh evidence fields. This is
an evidence gap, not demonstrated legacy frequency inaccuracy.

Future host/worker integration, source custody, general supports, actual model
benchmarks, licensed comparisons, native UI, site-specific policy and
engineering qualification remain separately gated.

## Full authored archive host and interactive diagnostic (separate commit)

The independent panel in Calc's inspector explicitly selects the modal or directional
spectrum diagnostic; inputs start blank. No native method is selected or changed.
The host demands matching full source-independent Sketcher archive/revision/up-axis,
exact live node coordinates, support role, member endpoints, raw archived properties
and normalized live section/mass values. It refuses source custody, source HOLD,
preview/staleness, disconnected/unsupported members, nonzero pressure, non-isothermal
explicit case selections, contact or movement. Unloaded analytical basis and complete
mass ownership require separate affirmative inputs. Point mass is explicitly entered
by node ID, not inferred. The worker uses the separate `pts-iso-dynamic-diagnostic`
key and suppresses stale output using exact live snapshot and archive witnesses.
The inspector shows frequencies, energy, Rayleigh eigenvalue, residuals, effective
mass and direction-specific response magnitudes; edits cancel/clear old diagnostics.
This is not a source-bound route or native result publication.

Host unit/worker suite: `node --test tests/pts-iso-dynamic-calc-sm06.test.mjs`.
Browser journey spec: `e2e/sketcher-sm06-dynamics.spec.js`. Browser execution must
be verified separately if not yet complete; test source alone is not browser proof.
