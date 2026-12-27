# ISO05C — direct legacy CII rigid source import

Actual source control from PTS source gate at pinned `622eddd...`.
Same raw UXML SHA `a246b07ba2baba6a7ee4491c622297301f4bc55eb50e66cbc44506bc48fd0f91`.
Source: 3 nodes/2 segments, 86mm rigid with exact 130 N/9.80665 =
13.256310768713067 kg. Target before: "The source has no usable pipe route
to load." Cause: old importer relies on per-component EP1/EP2 roles;
this source uses graph segment start/end anchor IDs and cross-owner shared
anchor ID. Target now directly uses exact original IDs for the bounded
one-segment PIPE and explicit verified legacy CII rigid graph, no distance
join. The source rigid interpreter is byte-identical from PTS.

Actual local import: 3 nodes/2 members, root explicitly fixed source anchor,
body RIGID, declared mass once, zero remains zero; unknown body material
remains unknown. Raw component retains UNKNOWN source type; raw source
file unchanged. Geometry-only approved projection; body/source authority
HOLD enforced again by raw reparse, even if cached markers removed.
Legacy source edited-UXML export refused, native save preserves original.
Reject conflicting mass, type, source segment ownership, length, units,
invalid section. More complex legacy CII graph remains standard import
with explicit unresolved body HOLD, not automatically solved.

Remaining: verified source rigid resize/convert-to-pipe and source edited
exchange; body stiffness/inertia, COG, fluid envelope and source engineering
qualification. No merge/default change/actual plant design.
