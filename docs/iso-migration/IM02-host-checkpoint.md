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

## Durable candidate integration

The verified source snapshot is now committed at `vendor/iso-draw/`, including all 658 original files and three host/manifest files. The repository tree before preview wiring is exactly `0c3e57ce9ce1aacc7e56954e83d28ca7327a17e7`. The Vite opt-in flag `VITE_ISO_DRAW_PREVIEW=1` mounts a dedicated lazy parent tab and serves the allowlisted same-origin runtime assets from the vendored tree; normal production builds do not expose the unqualified preview. The original nine public qualification records are unchanged, not repurposed to mark Iso Draw qualified. The preview shows an explicit engineering qualification warning.

Actual parent browser test: desktop 1366×768 and mobile 390×844. Both start with no Iso runtime network requests, author 3 legs/5 segments/2 elbows, navigate to PCF, unmount the iframe, re-enter and restore the same geometry. An initial test exposed React Suspense retaining an old hidden iframe during lazy tab loading; independent keyed boundaries correct it. Both corrected browser journeys pass with zero page/asset failures. Canvas measures 1018×477 on desktop and 376×209 on mobile inside the parent: mobile compacting is still needed. No release or solver qualification claim. The next phase includes actual catalogue/fitting/support and PDF/UXML replay, rack handoff, screen performance and full route qualification; only then promote to the public QA registry.
