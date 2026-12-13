# BM4_L source frame stiffness in 3D Calc

The opt-in is in **Params → Load cases → Source mechanics**. Import the reviewed
BM4_L source profile, select imported strain and stiffness and both listed tee
connections, set **Bourdon: translation + bend opening** and
**Pressure-corrected elbow flexibility**, then check **Use source pipe shear and
elbow stiffness**. The option is not selected on profile upload. Saving a project
persists the explicit selection and the profile. Existing profiles without
frame data and projects that leave the option off retain their prior behavior.

The profile applies as a pair to the witnessed source model. Straight pipe
without separately declared body stiffness uses the source shear area A/2 in both
planes. Each declared arc uses the source chord count and effective rigidities,
not an extra multiplier on top of the existing elbow factors. Existing reducers
and explicit component stiffness choices are unchanged. This is a structural
stiffness option, not a code-compliance or stress-intensification claim.

Generate the profile from a pinned LFEA checkout and the reviewed, friction-off
BM4_L 3D Calc project:

```
node scripts/create-bm4l-material-profile.mjs <LFEA checkout> <reviewed 3D Calc project JSON> <new profile JSON>
```

The generator compares the reviewed project with a fresh source conversion and
checks all 72 chord matrices against the native LFEA compiler. Runtime reports
record whether the option applied. Changed geometry, incompatible pressure/tee
settings or active contact leave the option unapplied and report why. Validation
used CAESAR friction-off L2, L4, L6 and L14 (L5 minus L6). L15 was not scored.
The acceptance comparison covered the same 157 unambiguous source ends; 65 were
not in that comparison. The 100 N and 100 N·m cutoffs are reporting thresholds,
not equilibrium tolerances.
