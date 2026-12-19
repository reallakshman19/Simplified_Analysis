# Vendored: graphic-mapping (GraphicMappingProtocol.v1)

Read-only copy of `src/graphic-mapping/` and its basis documents from the portable kit
`graphic-mapping-protocol-kit.zip` (repo reallakshman19/3DMarkupTool, folder `docs/`).
The kit was not committed upstream when it was copied, so `VENDOR-MANIFEST.json` records the
SHA-256 of the zip instead of a commit. Replace it with the commit at the next refresh.

- `math.js`, `supports.js`, `components.js`: pure rules. Input in mm; output is a list of shapes (the IR).
- `three-adapter.js`: turns that list into three.js objects. `THREE` is passed in.
- `svg-adapter.js`, `rvm-adapter.js`, `model-bridge.js`, `index.js`: not used by the app; kept so the kit stays whole and its own test runs.
- **Read-only here.** Changes go to 3DMarkupTool first, then re-copy and refresh the manifest.
- Drift guard: `npm run check:pcd`. The kit's own test: `tests/graphic-mapping-protocol.test.mjs`.
- App side: `src/core/graphics/` (see `docs/GRAPHIC_MAPPING.md`).
