# ISO05 — CII14 converter geometry-review projection

Explicit CII14 converter geometry-review / analysis BLOCKED input is a
different exchange class from complete native PTS or simple legacy CII.
The general component EP/piece reconstruction previously skipped
unknown RIGID_AXIS bodies and could merge coincident unrelated stations.
The source declares complete physical segment endpoints and station IDs.
Use those exact records, not a guessed bridge or nearest pipe.
The source's station-specific half-millimetre display bucket is retained:
distinct stations are separate even at coincident positions and same ID
at different buckets is separate. Every physical source span is drawn,
including sub-millimetre spans, with original anchor/owner IDs; support
association segments are not pipe. Any same-station display discrepancy
is recorded with the original anchors intact. Unsupported or malformed
source physical span types/owners/stations are rejected, not silently omitted.

Retain exact raw physical sections (no schedule inference), support
station evidence (no automatic engineering restraint), source point fitting
identity and tangent evidence without assuming physical bend or tee arms.
Explicit qualified-exchange rigid mass witness may be shown; unknown
body type/weight is not given native mechanical authority.
Original source diagnostic rows retained. Immutable raw header BLOCKED
provides an independent custody HOLD even if working metadata is edited;
ordinary Calc or edited neutral export remains withheld.

Synthetic source graph regression: direct station/segment identities, short
unknown rigid geometry, coincident separate stations, explicit support law,
no false analysis report or edited export. Existing small legacy direct
rigid importer unchanged. Actual supplied model benchmark was performed
privately, with no supplied input or derived project data committed.
This is geometry projection only, not analysis-ready CII regeneration,
rigid-body/branch/elbow or support mechanical qualification.
