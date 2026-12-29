# LFEA reviewed source mechanics: isolated review candidate

**ISOLATED REVIEW / ENGINEERING RELEASE HOLD.**

This paired PR puts the actual executed numerical trial and source-station review logic under version control so a reviewer can inspect/reproduce it without promoting it into production. Existing solver source and UXML UI files are unchanged. The three exact review patches materialize the tested solver closure into an automatically cleaned temporary directory. This is intentionally isolated, not a claim that LF07 production UI integration is complete.

## Scope and base

- PipingTools_Analysis: base dot/pts-cii14-auto-cold-reference at 1e4122d65755f6446551c4dcbc84941343d945fe (#93).
- Simplified_Analysis: base dot/sa-ef39-auto-cold-reference at 2a6bf86740d4f0ba9dd025a645b6be937cbcdd22 (#237).
- Their shared-engine closure consists of 137 byte-identical files. The review closure has 138 files; nine source modules changed, including one new module. manifest.json locks every base file, patch and resulting review file by SHA-256. Both repositories have identical review content.
- External read-only LFEA reader baseline 08858076ed5782b3c6a374ec2001eb1936baacf6; no edits to LFEA or 3D_Converters. Source UXML/converter prior PR lineage, exact PR status and relevant files are documented in [UXML_PROVENANCE.md](UXML_PROVENANCE.md).

## Changes, logic and evidence

| Patch / logic | Affected solver modules (all under src/iso3d/solvers/engine/frame/) |
|---|---|
| patches/01-chord-shear.patch: honor explicitly reviewed original sourceArcDiscretization.chordCount and positive six-component rigidity (EA, GJ, EIy, EIz, GAy, GAz); transfer metadata to child chord. Timoshenko bending stiffness with phi=12EI/(GA L²), GA=G·A/2 only for reviewed straight case. Bypass incompatible member case reuse. Do not alter source geometry. | componentMesh.js, stiffness3d.js, memberCaseReuse.js |
| patches/02-tee-surface.patch: source tee branch offset moves elastic end to surface; signed branch end and owner, shorten elastic span, Schur complement of finite rotational spring(s); transform stiffness/load with HᵀKH and Hᵀf while retaining centerline DOFs; separately recombine mechanical/thermal achieved factors. Surface wrench reverse-transport, shifted applied mass center and branch strain energy; no fictitious stress inside offset/rigid interval. | New branchEndCondition.js; solveSpatialFrame.js, achievedLoadStage.js, frameMemberResults.js, physicalResultProjection.js, appliedMassProperties.js |
| patches/03-bourdon-translation.patch: independently explicit flag + TRANSLATION pressure mode only; existing reviewed native SA interpretation suppresses axial pressure extension on exact source-owned arc chords while preserving pressure membrane. No opening moment or translation+rotation support claimed. | solveSpatialFrame.js |
| stations/map-source-stations.py: original INPUT_BASIC_ELEMENT_DATA/INPUT_BENDS and OUT angle/node declaration, exact source pointer/owner/radius/angle, automatic-angle sentinel reconciled with actual OUT, explicit tee center/surface, FROM/TO/end identities. No nearest-node merge. | Review script only; no production geometry mutation. |
| stations/station-recovery.mjs, reconcile-private.mjs: actual mesh child endpoint or reviewed surface translation, signed force/moment and consistent axes; physical section stress recovery. Reported source SIF/SSI only used as separate diagnostic after solve if independent factor authority missing, never a structural input. | Review-only station ledger; pinned SA native helper and LFEA factor module dependencies. |
| stations/material-strain-review.mjs: differential free expansion from exact code/material mapping and authorized library's provisional 21°C secant curve at actual installation temperature; compare rounded source OUT as falsifier, no response fitting. | Review helper; no production catalog edit. |
| materialize.mjs, replay-sealed.mjs: closure and patch digest checks, isolated temporary directory, sealed input and exact result digest, refuse unknown case alias. | No caller/UI imports, no arbitrary source approval. |

## Actual numerical evidence

evidence.json is a sanitized public register. Four model names are private aliases A/B/C/D; original owner source geometry, reports, exact reference rows and compiled inputs are excluded from both public repositories. The private evidence ZIP hashes are included. Owner-authorized private evidence and sealed input pack support independent reproduction.

- 12/12 exact paired named-case receipts; 10/10 exact paired constructed Auto-history receipts; re-executed using the isolated candidate closure in each checkout. No new licensed CAESAR II rerun.
- 180 unique original element result rows and 182 unique source nodes across four models; 510/510 source translations (485 physical computed nodes and 25 derived tee surface diagnostics). Surface rotations not qualified. 69/69 force and 69/69 moment vectors passed original comparator. Largest force 1.763%, moment 1.206%, peak-normalized translation 1.335%.
- 1,006 stress-end records: 496 bounded comparisons, 273 provisional OPE/tee/reducer diagnostics, 51 independent factor HOLD with separate source-reference-factor diagnostics, 186 N/A (rigid or no source stress). Max 4.648% recovered point error; separate reference-factor diagnostic worst 6.978% on very small stress (0.003418 MPa absolute). Not full-code or allowable checks. Original source stress failure remains.
- Case D L3 reaction error reduced 5.509% to 0.666% using original material curve rather than rounded OUT strain; no response fitting. Exact reported reducer angle retained. 25 source tee cases witnessed; pressure translation rule applied to 66 source-owned arc chords in case A.
- Auto: 148/148 contact increments converged, 103/148 passed strict numerical structural and dimensioned force/moment equilibrium checks. 45 strict failures intentionally retained. No positive friction in these originals; do not call this friction qualification. Prior CII14 Auto cold evidence belongs to different source models.

## Run the review

Run the synthetic gate with Node.js 22 or later and Git. Python 3 is used for station mapping.

Use Linux x64 with Node.js v24.24.0 for the frozen private receipts. The independent run reproduced the complete result digest for all 12 named cases and all ten Auto histories in each checkout. On Windows x64 with Node.js v22.23.2, all sealed input digests matched and the full result digests differed from the register. The replay runner requires an exact digest match.

From each exact stacked checkout:

    node --test review/lfea-source-mechanics/review.test.mjs
    node review/lfea-source-mechanics/replay-sealed.mjs A-L2 /authorized/private/A-L2-exact-input.json

Synthetic checks cover closure digest / exact patches, Euler-Bernoulli flag-off, independent Timoshenko shear, arc count, incomplete arc data and invalid rigidity, tee START and END geometry/equilibrium and spring compliance, incompatible tee stiffness overrides, pressure translation and rotation refusal, stage recombination, material interpolation/refusal, sealed-input tamper and retained fail counts. Source-station scripts require owner-authorized original files, compiled frames, extracted source tables and pinned upstream factor/recovery checkouts. Private review pack includes exact reproduction steps. Hosted CI runs the public synthetic gate only, not private original models.

## Known issues / next work

1. Source authority / UI: raw pilot flags are not public input validators. A general production caller is unsafe; none is added. Need versioned source digest and report custody, strict units/provenance, unique owner/station, exact source support/material/SIF/pressure/load semantics and real UXML round trip with preview/apply/Undo, guarded production release. See UXML lineage.
2. The trial rejects incomplete arc declarations and tee branches with an explicit component stiffness override. Production integration still needs rejection tests for unsupported modal, response spectrum, wind, rigid offset, split, point mass, and taper combinations. Confirm source receipt freshness, applied rigidity reporting, case cache ownership, and the source stress trace.
3. History/precision: 103/148 strict Auto checks, 45 still withheld (force-X and moment-Z). EF37 double-double cold reference closure has not been integrated with these source-specific mechanics. Restart signatures must include source tee/arc/pressure ownership or refuse stale restart. Review short source carrier cancellation, energy/work, thermal factors and applied mass without moving source geometry or loosening tolerance.
4. Stress: 51 source factor HOLD, 273 provisional operating/tee/reducer checks. Need independent threaded/weldolet and B31J OPE stress factor and code rule validation, physical surface rotations, reducer pressure stress. Virtual tee-center diagnostic is reporting-only. Source code failure must remain.
5. Case scope: additional original EXP/HYD/OCC and one model's OPE/duplicate SUS not executed. Original load application history not verified. Material source reference/edition interpretation provisional; no output-fitted input or inferred support/allowable/fitting.
6. Production source UI integration, revised UXML custody and re-export, a native CAESAR rerun, and engineering release remain on HOLD.

[Independent review prompt](REVIEW_PROMPT.md) is included. Treat this as NO-GO for engineering release regardless of CI.
