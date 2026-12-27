# SM06 named physical-state coverage

Independent diagnostic only, not native case publication or edition-specific
piping-code assessment. The separate task `pts-iso-case-coverage-diagnostic`
calls the exact isolated PTS `piping-load-cases` registry. It is not a new
native solve option and is not available to source-bound Calc models.

Scope: 65 canonical mm nodes, 64 straight circular PIPE members in a connected
tree, explicit fixed/free restraints (no contact, movement, equipment, fitting
or junction effects), explicit metal density and insulation, zero base fluid
because every state declares its own fluid density, explicit common E and
Poisson ratio. All case results independently equilibrate the same geometry.

Required named states: SUS, OPE1, OPE2, HYD, at least one OCC/OCCn. Each declares
category, provenance, total independent acceleration, uniform thermal strain,
fluid density, pressure (MPa) and axial ownership. HYD requires positive
test fluid density and pressure. The pinned engine deliberately excludes
thermal load from sustained/occasional policy: nonzero input is refused
rather than silently dropped. Positive pressure requires explicit
CLOSED_END_EXTENSION; positive MEMBRANE_ONLY direct PTS runs are partial
because pressure extension and induced moments are not solved. External pressure,
other axial ownership, component checks and arbitrary prestress are not enabled.
No default state values, pressure basis, damping or load multipliers.

All declared states must achieve complete frame equilibrium, physical mass
closure, finite signed force/displacement and achieved member pressure.
Code/allowable status is tracked separately from calculated frame response.
The pinned piping-case registry returns PARTIAL without code authority;
the diagnostic intentionally retains complete mechanical receipts without
publishing native code utilization. Each state×member coverage row explicitly
reports mechanical equilibrium, nominal pressure recovery if provided,
component/code WITHHELD and null allowable/ratio. No component acceptance is
inferred from straight-pipe controls.

Explicit from/to ranges use signed endpoint subtraction for nodes and members.
If acceleration, fluid density and pressure ownership are identical, this is a
thermal-only signed linear difference; otherwise it is a multi-effect signed
difference, not an expansion stress range. Range ratios remain null. Native
vendor range endpoint ownership must be resolved; code compliance is withheld.

Tests: actual Node worker entry, five hand-calculated cantilever states with
mass, signed axial/lateral displacement, reaction, root moment, pressure
extension and Lamé inner hoop; three signed ranges (thermal-only,
hydro/operating and occasional/operating differences); explicit negative
mutations for incomplete cases, conflicting pressure / thermal policy,
missing physical inputs, source scope, HOLD, unsupported components and
code input; cancellation, stale suppression and immutable SHA-256 digest.
No browser, active host projection or engineering qualification claim.

## Source-independent host and separate typed panel

The separate Calc host requires exact matching full authored Sketcher archive,
revision and orientation, with sourceModel=null, no source custody/HOLD,
exact archived/live node positions and explicit fixed/free roles, identical
member endpoints and raw archived properties and normalized section/mass
properties. The base model must have explicit zero fluid and zero native
pressure, no active native occasional or explicit non-isothermal case,
no movements/equipment. Every named diagnostic state instead owns its
declared fluid/pressure/thermal/acceleration basis. Explicit confirmation
requires no omitted point mass or prestress. No source-bound/native output
path exists.

The host binds the exact worker request SHA-256, engine pin, named state/range
IDs, input records and complete state×member coverage matrix. It refuses
forged input digests, duplicate coverage rows, unresolved authority or any
stale live/archive fingerprint. Archive SHA-256 is included in the host receipt.
Actual WT01 source evidence is refused before worker dispatch.

`PtsLoadCaseDiagnosticPanel` is an independent typed UI module, to be mounted
under the distinct Named-case diagnostic control. Blank initial fields; no
engineering defaults copied. Displays signed state and range evidence with
component/code authority withheld. Native case report, method and defaults
are unchanged. Input edits clear/cancel the old diagnostic.
Host tests: `node --test tests/pts-iso-load-case-calc-sm06.test.mjs`.
Browser journey: `e2e/sketcher-sm06-named-cases.spec.js` (requires integrated
mount and available browser; spec alone is not execution evidence).
