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

C26–C27 synchronized the shared contact-history JavaScript from the paired PTS
corrective tree: the original upstream commit/tree and 137-file base remain
historical provenance; the active closure now has 138 modules and a distinct
manifest tree SHA-256. The append-only localSynchronizedPatches records the exact
source tree and file digests for the two synchronized paths. Runtime receipts
bind this active closure hash; historical sealed tests retain their original
base and are materialized separately. No Rust/WASM or solver-default change.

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

C31 synchronized the corrected signed seating-root priority in the shared
contactEventHistory.js module from the exact paired PTS tree. Existing
local frame kernels, original base, settings and Rust/WASM remain intact.

C32 synchronized the finite-affine collinear contact-path continuation and
plastic-work consumer from the paired PTS source commit. Two new shared JS
modules bring the active closure to 140 modules; the original baseline and
historical synchronized patch digests remain unchanged. Native bytes and
solver selection remain unchanged. Certified work is limited to physically
proved affine collinear paths; other paths retain disclosed prior estimates.

C36–C38 synchronize the shared directional active-set scalar and guarded
ideal-normal contact path plus refinement-controlled vector numerical work.
The active closure now comprises 144 modules, bound to the exact PTS source tree.
Unsupported and adaptive paths retain explicit incremental estimates; no
solver default, native bytes or prior historical patch identities changed.
