# Isolated PipingTools_Analysis 3D Iso Draw solver closure

Read-only snapshot of reallakshman19/PipingTools_Analysis at commit
622edddc88d560f0228f4f19c3757c55ec352f67, Git tree
74b54e021315f6a65b61b3b6855358417e53706c. The app owner approved this
migration. The snapshot is only the transitive JS module closure of
src/iso3d/solvers/isoSolverRegistry.js (137 files, 691481 bytes). Relative
paths and exact bytes are retained; no database, source input file,
unrelated engine package, UI, or external dependency is included.

Integrity: VENDOR-MANIFEST.json, following SA's established LF SHA256
per-file and tree hashing. File hashes also match the original committed
bytes. Update the pinned source before refreshing the read-only copy;
do not patch the vendored solver locally.

One host gate: a dedicated PTS ISO solver adapter, separate from the
existing common PCD vendor/API. Use only worker-loaded explicit
diagnostic/opt-in solver IDs. The engine's CALCULATED/PASSED and
isQualified fields describe its own computation, not engineering release,
plant model, material authority, source custody, or a default selection.
Existing PCD and SA methods and defaults are unchanged.

The registry declares 13 solver IDs. Registration alone is not SA UI
coverage or qualification. For SM02, direct kernel/registry provenance
and adapter/worker contracts are the gate; subsequent phases qualify
specific contact, load history, stress, component and dynamics workflows.
