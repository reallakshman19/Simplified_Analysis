# ISO04: bounded missing section and spring fix owners

Original source PipingTools_Analysis `622edddc88d560f0228f4f19c3757c55ec352f67`, `isoBulkSections.js` and original bulk-fix gate 8/8. Target previously required typing a new common schedule even when it was already declared, and the bulk-fix workflow did not complete pending authored springs.

Readiness → Bulk Fix has two independent owners:
- Fill missing dimensions from exact declared catalogue section. Exact pinned PCD pipe table, declared normalized schedule and NPS/DN/OD, all existing valid dimensions consistent; no nearest OD, rounded nominal size, guessed schedule or replacement of nonblank dimensions. Missing OD or wall fill only. Source-owned, conflicting, locked and separately reviewed fitting sections are refused. Explicit zero never treated as blank. Existing wall allowances cannot consume the matched wall.
- Fill missing authored spring rate / preload. Explicit user-supplied positive values complete a current, independent, authored spring law only; retain existing positive values, reject stale station/host/vertical axis, mixed law, or source ownership. Existing zero or negative requires individual review; no implied force or preload. The existing authored-support law and transaction owner generates the exact accepted node fields. No solver or source-default changes.

Scan individually eligible rows and refusals, select, preview exact before/after, Apply as one Undo per owner. Source reducer and unresolved source spring authority remain separately reviewed/HOLD. The tests use the original NPS4 Sch40 section 114.3×6.02 mm and independently authored pending spring inputs. A desktop journey is authored; engineering release remains withheld.
