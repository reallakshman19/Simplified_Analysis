# SM04 bounded PTS contact history foundation

## Status and scope

New files only; no changes to SM02/SM03 adapter, task table, renderer,
method defaults, project settings, source-law authority or legacy PCD
solver. The actual PTS pinned registry is used in the tests. The
application worker and typed UI integration are a later integration step
on top of the explicit SM03 source-law compiler (do not publish this
foundation alone as a finished desktop workflow).

## Explicit case shape (one operating thermal profile only)

The host builds a reviewed canonical geometry and supplies fully resolved
cold and hot case snapshots. No raw UXML or project name grants authority.

    const input = {
      scope: { kind: 'REFERENCE_FIXTURE', id: 'case-id' },
      geometry: { unit: 'mm', nodes: [...], segments: [...] },
      baseSettings: { ...explicitCanonicalSettings },
      cold: {
        id: 'SUS', category: 'SUSTAINED', settingsBasis: 'RESOLVED',
        settings: { ...explicitCanonicalSettings, thermalEnabled: false }
      },
      hot: {
        id: 'OPE', category: 'OPERATING', settingsBasis: 'RESOLVED',
        settings: { ...explicitCanonicalSettings, thermalEnabled: true }
      },
      controls: {
        operatingIncrements: null,      // null = AUTO; integer 1–32 = MANUAL
        rampSustained: true,             // opt-in mechanical SUS ramp
        warmStart: true,                 // numerical predictor only
        maxIterations: 80,              // 1–1000 per increment
        forceToleranceN: 0.000001,      // positive, no looser than this
        gapToleranceMm: 0.0000001,      // positive, no looser than this
        thermalSubsteps: 1,              // 1–128
        refine: false,                  // explicit refined recovery choice
        reverseThermalFactor: null,    // null = single OPE; [-1,0) = cycle
        sustainedFriction: true         // physical SUS law, distinct from warm
      }
    };

Every control is required (including explicit null/false). The example
above is a declared diagnostic setup, NOT a default change. No guessed
material, density, thermal strain, pressure, contact law, or gap. Member
and case settings are validated by the canonical SM02/SM03 adapter
before solve; geometric source projection and HOLD decisions belong to
the actual active authority gate, not these JSON fields. No imposed
movements or changed mechanical/property/contact input between SUS and
hot are accepted in this constant-mechanical thermal history. Case
mechanical factor=1 after sustained ramp; the thermal factor changes.
Separate pressure/load histories, OPE2/HYD and law changes require later
case-specific gates (SM06). Cold friction may explicitly differ from
operating friction, as in PTS's sustained-friction toggle.

compilePtsContactHistoryPlan produces one versioned plan, named target
checkpoints and a request with geometry, baseSettings, steps and an
explicit adaptive {sustained,thermal,refine,cycle} object. For manual
increments, create exact equal thermal fractions and exact full target
IDs; automatic fractions are chosen by the pinned engine. A cycle adds
COOL, REVERSE, REHEAT. Warm start affects numerical guesses only; rejected
trial references never become physical increments.

## Proposed SM02/SM03 adapter/worker integration

- Extend the contact-history method-specific input allowlist ONLY for an
  explicit adaptive object, preserving the previous explicit-history
  worker contract. Do not loosen any existing canonical, section, mass,
  signed law, pressure or source checks. Call
  validatePtsHistoryExecutionInput(input) in addition to existing
  geometry/settings/finite/ownership validation.
- Permit only the bounded additional settings:
  trackContactTrials, contactWarmStart, contactMaxIterations,
  contactToleranceN, contactToleranceMm, contactSubsteps, contactRecovery,
  contactFriction, caseMechanicalFactor, caseThermalFactor, caseThermalStrain.
  The validator enforces explicit matching controls, exact case
  category/order, constant mechanical basis, finite load factors and
  input-data checks. Keep forceRun/profileExecution forbidden. Existing
  PTS engine default values are not imported into the SA defaults.
- Use actual model source/law authority before compile, not a stored
  approval flag. Capture full live source/model/settings revision and
  scope fingerprint. Pass runPtsHistoryDiagnostic an isCurrent callback
  that re-reads the actual live source and exact input snapshot, checks
  source HOLD and stale model/method/controls before and after worker,
  plus invoke using the explicit PTS task and cancellation signal. Worker
  receipt must match input SHA256, pin, scope, method, status and diagnostic
  authority. No raw JSON scope claim is a custody check.
- projectPtsHistoryReceipt independently reconciles step/target identities,
  expected fractions, accepted predecessor chain, rejected cutback toward
  prior accepted factor, attempts and convergence truth, per-increment
  budgets, signed contact work and aggregated dissipated work. It exposes
  diagnostic trial residuals/counters, rejected vs accepted disposition,
  warm/cold/retry/reused starts and stop reasons. Only exact named,
  calculated checkpoints with within-tolerance reported contact residuals
  have frames. No intermediate/rejected/partial/nonconverged frame can
  populate OPE or EXP. EXP support/range calculations remain separately
  qualified. replayAcceptedPtsHistory re-projects the raw history result,
  then reconstructs ONLY its accepted increments using original physical
  inputs, explicitly disabling the numerical warm predictor. Replaying a
  partial prefix cannot promote an unreached full target.
- Existing SM02 diagnostic-only wrapper remains non-engineering qualified
  even if raw PTS engine returns CALCULATED. Integration must not write
  native report context or alter ordinary Calc solver defaults.

## Typed desktop control/table acceptance (SM04 integration)

Provide an explicit PTS history panel/tab in the SM03 opt-in workflow,
not a forced JSON editor. Keep source review blockers alongside the input
table and never enable Run while unresolved source laws or stale input.

1. Stage table: cold SUS (read-only constant mechanical basis summary),
   hot OPE, optional COOL/REVERSE/REHEAT. Visible per-stage IDs, category,
   requested mechanical/thermal factor, source/case scope, pressure and
   load basis. Show generated step preview for manual counts. Automatic
   increments blank/null in the control only after the user explicitly
   chooses AUTO. Do not show numerical placeholders as user-specified values.
2. Controls: segmented AUTO/MANUAL, exact integer count field, explicit
   ramp SUS, warm predictor toggle, iteration cap, force/gap tolerance
   units and bounds, thermal substeps, refined recovery, initial SUS
   friction and optional signed reversal. Show validation error at precise
   field; applying controls changes only this opt-in workflow. Undo/cancel
   restores previous explicit settings, preserves current result staleness.
3. Results: separate Accepted stage and Rejected trial tables, requested
   factors vs achieved factors, predecessor ID, convergence state, warm/
   cold/retry/reused, iterations, substeps, force/gap residuals, governing
   exact contact/node ID, stick/slip/open counts, failure/stop reason,
   dissipated work only for accepted steps. No stale or partial full-load
   utilization, no green engineering release badge; diagnostics only.
4. Exact accepted full checkpoints include source/method/revision receipts.
   Row click highlights the exact node/contact or input field. On failure
   show last accepted factor and allow a new explicitly reviewed run with
   finer increments or smaller steps, never weaken tolerances or silently
   change method/solver. Cancel, edits, model/source changes immediately
   invalidate results. Replaying the accepted prefix shows which target
   was never reached.
5. Actual desktop tests: select AUTO, MANUAL count, ramp/no-ramp, warm/cold,
   thermal cycle, inspect rejected row and exact predecessor, compare full
   result, cancel stale worker, edit scope/law/controls and verify withheld
   result, save/reopen only supported controls, preserve existing source
   HOLD cases. Full source-bearing engineering acceptance remains held.

## Independent synthetic evidence

The 4-rest synthetic fixture derives the PTS coupled-friction test
topology, using explicit E=200000 MPa, nu=0.3, steel density 7850 kg/m3,
fluid density 1000 kg/m3, positive 1.5 MPa closed-end pressure, explicit
thermal strain 0.0003 and tangential stiffness 100 N/mm. With iteration
cap 4 and unchanged tolerances, the one-increment manual OPE fails
(PARTIAL, last accepted SUS); AUTO reaches OPE with 12 accepted stages
and two rejected attempts. The second rejected OPE@0.975 retries from
OPE@0.725 to OPE@0.85, not from a rejected state. Accepted-only cold
replay retains the 75.7364453804 Nmm dissipated work. These are actual
pinned-kernel receipts on a synthetic fixture, not independent full
plant-calculation approval. The frozen EB20 analytical references
separately check 228 fields per case, unaffected by this new plan.

Warm/cold cost and accepted-step parity must use an identical explicit
physical path. Adaptive ramp schedules may legitimately choose different
step widths from iteration counts; compare replay of the same accepted
path rather than claim equal accumulated work across different
discretizations. No timing improvement claim.

## Integrated SM04 candidate
The explicit opt-in path is now available through the Contact diagnostic panel. Existing independent and fixed history paths use typed stage rows rather than a JSON textarea. Load rows select current IDs and require all six finite signed components; zero is distinct from blank. Add/remove/reorder stages remains available, with exactly one stage for independent, up to 32 for fixed history, and exactly two named ordered cold/hot stages for adaptive thermal history. Automatic and manual increments are explicit. Adaptive mode requires equal mechanical inputs; absent zero rows are canonicalized only over the declared load-node union. All material/pressure/contact/source gates are inherited from SM03.

The worker adapter allows history-specific controls exclusively when a validated explicit adaptive contract is present. Unknown/implicit controls and forced execution remain refused. The same SM03 live snapshot, source archive, revision and option binding is verified before output can be shown. The host projects accepted trial evidence and then independently verifies signed equilibrium, pressure-contact basis, contact force/gap/friction/stiffness and finite node-frame results on accepted IDs only. Rejected attempts carry typed residuals and chronology, never a frame. Physical verification failure withholds that and subsequent checkpoint frames while preserving any earlier usable prefix. Both the last numerical acceptance and last verified acceptance are reported separately. No result is published to native reports, no source-bearing exception, no method default changes.

Hosted E2E extends the existing selected SM03 suite with the actual typed controls, automatic/manual paths, five named cycle checkpoints, exact selection, invalidation on edit, and unchanged native HOLD. Local browser command was attempted but the Vite startup failed `uv_interface_addresses` EPERM and local pinned Chromium is unavailable; browser execution remains pending hosted checks, not claimed locally.
