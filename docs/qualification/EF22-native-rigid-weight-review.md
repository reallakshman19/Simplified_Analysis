# EF22 Native CII body-weight review

The original CII14 fixed-width RIGID section is decoded only after the original
source envelope and force units have been verified. CONTROL and each element's
rigid record pointer determine the exact ownership. Missing, duplicate or
unowned pointers, malformed weights, and mismatched working spans are refused.
The raw type code is preserved; a converter label is shown separately, not
promoted into an independent type qualification.

The comparison uses the original native N value, not a rounded UXML weight.
The converter's six-significant-digit weight is checked against the native
value with its rounding envelope; the native body mass is N/9.80665.
Explicit zero is not missing data. [CAESAR II rigid weight](https://docs.hexagonppm.com/r/en-US/CAESAR-II-Users-Guide/Version-12/335041)
excludes fluid and insulation and does not add them to zero-weight construction
elements. [Fluid weight](https://docs.hexagonali.com/r/en-US/CAESAR-II-Users-Guide/Version-13/335602)
uses an equivalent straight internal pipe volume for nonzero-weight rigids.
This change is the dry-weight evidence stage only; insulation, fluid, effective
rigid stiffness, COG, loads, fitting flexibility and full solver transfer are
not assumed. No physical solution or code compliance is exposed.

In Original CII source issues > Verify embedded CII restraints > Native rigid
body weights, inspect the exact source and select a working owner. Confirm the
weight basis, preview the entire group, accept the evidence explicitly, or
cancel it. An unmatched owner blocks the group and can be inspected separately.
Undo removes the review receipt. Model geometry, original CII bytes, source
release HOLD and solver defaults remain unchanged.

Synthetic gates exercise exact-vs-rounded mass, zero weight, multiple owner
refusal, stale preview, undo and held Calc handoff. Private original models
are not stored in this repository.
