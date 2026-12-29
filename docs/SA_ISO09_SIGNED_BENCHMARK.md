# ISO09A — source signed location-based numerical comparator
Source `scripts/iso3d-benchmark-comparison.mjs` copied byte-identically,
physical XYZ Euclidean location, ambiguity/duplicate/missing rejection,
global RMS, peak and signed components. Adapted to current exact native
Sketcher/Calc receipt. Separate force N, moment N m, movement mm, case and
project up-axis, named reference and explicit sign convention. All reference
locations are critical (no resultant-only acceptance). Declared point,
relative and absolute tolerances are required; zero handled via absolute
tolerance. Bounded 1,000 reference / 5,000 candidate rows; no silent
coordinate transforms, unit conversions, case substitutions or fake zeros.

Actual SK20 previously frozen independent analytical cantilever control:
SUS root signed reaction 1930.33250749668 N and signed Y moment
−3698.51708436364 N m. Both current target outputs match; changing
action/reaction convention fails, stale receipt and wrong units refuse.
CSV focus and full receipt JSON with reference/thresholds; changing model
or inputs withdraws the results. Numerical agreement alone is not
code, plant, independent authority or engineering release.
