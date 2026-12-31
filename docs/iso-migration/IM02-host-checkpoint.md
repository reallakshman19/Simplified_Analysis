# IM-02 compatibility host checkpoint (not release qualification)

Pinned donor 0c03432cad43412ec6c0c34e3d4da912c6d5754c. The local staging tool copies exact source and data from Git, recursively resolves relative JS dependencies, and preserves asset paths. It includes the donor's original SVG/DOM authoring, solver, PDF worker, code data and catalogue packs. The host adds its own DOM scope, local session key and lifecycle; no donor module is rewritten. Generated staging is intentionally ignored until the dependency and licensing inventory has been reconciled and durable source vendoring completed. No runtime access to donor GitHub is needed for the staged copy.

Run:
```sh
python scripts/stage-iso-donor.py /path/to/PipingTools_Analysis public/iso-donor-stage
python -m http.server 5189 --bind 127.0.0.1 -d public
ISO_STAGE_URL=http://127.0.0.1:5189/iso-donor-stage/pipetools/index.html node scripts/iso-donor-host-browser.mjs
```
The host mounts 658 exact donor files (36,540,920 bytes); manifest includes per-file SHA-256. Actual Chromium blank-start UI: two routes at 1366×768 and 390×844, each 3 manually entered legs and 2 auto elbows, actual project download, reload and exact node/segment identity. Zero page/HTTP errors on those two journeys. The browser results do not qualify every drawer, route, solver, imported project, catalogue, PDF, or mobile landscape.

Outstanding before IM-02 release: commit complete permitted dependency tree in recipient repository, add lazy React tab isolation and parent lifecycle, connect section/rack handoff, verify catalogue and PDF paths and load/recovery storage; keyboard/resize, failure and transition tests. IM-07 additionally requires preserving unknown outer project extensions in real Save/Open, not just contract; IM-06 tests must prove model-only editing and import/undo/export never call the exclusive solver preview worker, including fully dimensioned geometries. No solver defaults changed and no deployment authorized.
