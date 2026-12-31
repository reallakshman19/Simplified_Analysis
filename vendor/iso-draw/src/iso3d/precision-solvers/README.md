# Optional cold-reference precision overlay

This is **not** the default solver and not a production or engineering release.
The UI requires an explicit selection. The original solver tree stays unchanged.
The overlay exposes only two diagnostic dispatch paths (spatial-frame-3d and
contact-history), using the original registry/pipeline/validation contracts.
The exact normalized source checksum is recorded in manifest.json.

## Numerical basis

* Preserve the physical relative end deformation for each beam:
  d = [u_B - u_A - rotation_A × (x_B-x_A), rotation_B-rotation_A].
  The original end-B 6×6 stiffness block defines the same beam operator
  Bᵀ K_BB B, including tapered and skewed members. Construct and accumulate
  this operator using two double words, retaining rigid-body force/moment
  identities rather than modifying calculated reactions.
* Carry the low words through condensation, sparse scaled factorization,
  displacements and homogeneous friction updates. Recover residuals directly
  from the original reduced equations, including signed low-word components.
  Original force, displacement and pivot limits are not relaxed. The explicitly
  selected reference uses at most 320 contact iterations, not a changed default.
* Keep the unchanged baseline option. Verify accepted reference frames with
  original Coulomb criteria, strict free structural residual and separate
  dimensioned six-axis global wrench criteria. Reject failed physical results.

## Scope and evidence

Cold mechanical-only continuum-beam reference with explicit source boundaries,
contact and reviewed material/geometry. Thermal, pressure/code checks, modal,
actual operating-case sequence, and other mechanisms are not qualified.
The bilinear reference supports a single-increment monotonic backbone and an
Auto adaptive cold W branch guard: every accepted stage must remain in the
original elastic/open branch. Any accepted yielded law refuses the entire
reference; unloading/reversal after yield is not qualified. The original
zero-friction W+H reference can also use automatic proportional W+H loading.

Synthetic independent gates cover exact rigid-body modes for straight, skewed
and tapered beams, ill-conditioned high-precision factorization, large reduced
equations, 1,580 signed analytical contact history checks per repository,
228 cold curved multicontact comparison points per repository, explicit
optional dispatch, unchanged defaults and rejection safeguards. Private
actual source model evidence is retained outside Git.
