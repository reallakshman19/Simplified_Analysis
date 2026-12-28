# ISO10 rigid physical mass: independent bounded native PCD controls

**Scope:** 16 static source-registry fixture controls; no WT02 identity, ordinary 3D Calc run authorization, source UI, inertia/modal, shared tee ownership or engineering release. Original PipingTools_Analysis source pin `622edddc88d560f0228f4f19c3757c55ec352f67`; unchanged native PCD pin `1cd0a91ee33e0b48cade8ce398b3bac1bc701e19`. The source replay reads the actual source ISO Draw registry from an independently pinned checkout, not the target's migrated PTS engine. The target executes the real PCD worker with a narrowly scoped mass input translation, not a migrated solver replay.

## Real baseline discrepancy
A 1,000 mm valve body, dry 20 kg, physical envelope OD 300 mm, insulation thickness 20 mm and density 100 kg/m³, fluid volume 2e6 mm³ at 800 kg/m³, explicit resultant COG at [400, 50, 0] mm and acceleration [0, 0, -10000] mm/s²:
- Original source mass = 23.61061929829747 kg (20 + 1.6 fluid + 2.0106192982974678 insulation). Native baseline = 21.6 kg (omits insulation).
- Explicit independent test translation gives 23.61061929829747 kg, native applied mass ledger, anchor vertical reaction +236.1061929829747 N, moment [11805.309649148736, -94442.47719318987, 0] Nmm.
- With explicit old fluid mass 8 kg, no volume and hydrotest density 1000 kg/m³, baseline incorrectly uses the old mass (28 kg including dry). Original source and native translation both give known 22.010619298297467 kg, missing fluid contribution retained as unknown. Explicit empty case uses zero fluid mass and does not reuse the old mass.

Insulation independent arithmetic: annular volume = π/4 × ((300+40)²−300²) × 1000 mm³, ×100×1e−9 kg/mm³. Fluid volume may be used only with verified density; case override invalidates prior explicit mass in absence of volume, except zero density is known empty. A missing exterior component OD is unknown, never inferred from pipe bore. Project/member density and insulation precedence is explicit.

The adapter uses the native rigid mass transport's precomputed insulation and input-issues fields while retaining `generatedRigidArm:false`, original dry owner and rigid kinematics. It resolves each independent static snapshot only; the original stored request remains untouched. Native fluid mass is compiled per snapshot; unknown mass is omitted with an explicit source basis and native ledger flag. The adapter status remains PARTIAL_KNOWN_LOADS if source coverage is incomplete even if the legacy native frame reports CALCULATED. Native receipt records its upstream pin and explicit adapter version. Both vendor manifests remain unchanged. No normal Run/default altered.

## Falsification and results
- 16 controls: member, project and case density; hydrotest; empty; explicit mass without volume; stale explicit mass on positive/zero-density case; unknown volume/density; zero volume; unknown envelope/density/thickness; zero insulation; project insulation; signed acceleration.
- 25 signed values per control (4 mass, 3 COG, 3 force, 3 moment, 6 anchor reaction, 6 tip DOF) = 400 values against actual independent source registry and independent closed-form arithmetic, plus source coverage flags, exact owner count and native applied-mass reconciliation.
- Negative/nonfinite physical fields, pre-meshed/generated mass inputs, shared owners and dynamic options refuse. No shared tee volume/insulation allocation is inferred.
- Reproduce source oracle: `node scripts/replay-pts-rigid-mass-controls.mjs /path/PipingTools_Analysis`. Exact fixture bytes must match. Target: `node --test tests/sketcher-pts-native-rigid-mass.test.js`.

## Remaining
Original WT01 remains PARTIAL: seven rigid physical owner fluid-volume and insulation geometry inputs are missing. A separate explicit synthetic complete variant would require reviewed per-owner and per-arm volume/envelope inputs, explicit contact-history-safe transfer and native worker verification against actual source ISO Draw. This standalone diagnostic is not that variant and does not designate WT01 as Benchmark1.
