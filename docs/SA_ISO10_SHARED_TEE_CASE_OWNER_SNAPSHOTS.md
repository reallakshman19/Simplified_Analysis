# ISO10 — shared tee case-specific physical owner snapshots

Original pinned PipingTools_Analysis `622edddc88d560f0228f4f19c3757c55ec352f67`; native PCD `1cd0a91ee33e0b48cade8ce398b3bac1bc701e19` unchanged. This is an explicit synthetic physical allocation, not proprietary vendor geometry or WT02.

The standalone case-specific mass correction in #174 now extends to exactly reviewed shared tees. A separate baseline review, matching original intact three ports and once-per-owner dry mass, must be supplied. Changed insulation thickness/density requires an explicit achieved-case nonoverlap allocation review. Immutable arm volume, base body envelope OD, original member IDs/port roles and total declared bore volume cannot change between cases. A density-only case (HYD) may reuse the original physical review. Unreviewed changed envelopes refuse; no automatic inference of nonoverlap, no duplicated owner mass. Exact source UXML SHA-256 binding and canonical review SHA-256 appear in the separate native result receipt.

## Actual pinned source and independent native comparisons

Original source registry three-arm TEE and separate original source writer/reopened AUTO four-node, three-member TEE UXML SHA-256 `89f305dd611585169b7ff567b6a6784b7df0e6a77b3c78a55b2193ff1f39cc67`. Dry owner 42 kg allocated once by actual native physical lengths; complete hypothetical nonoverlap fluid volumes 2, 3, 1 million mm³; original per-arm insulation and separate explicitly reviewed OPE2/SUS2 envelopes.

| Case | Dry owner kg | Fluid kg | Insulation kg | Total kg |
|---|---:|---:|---:|---:|
| SUS/OPE1 | 42 | 4.8 | 1.094845040 | 47.894845040 |
| OPE2/SUS2 | 42 | 5.35 | 2.521128105 | 49.871128105 |
| HYD | 42 | 6 | 1.094845040 | 49.094845040 |

Five CALCULATED native frames and original frame status, code PARTIAL. One actual owner row contains exactly three original arms, not one body mass per arm. 460 signed case +198 signed range values for each actual source replay = 1,316. Additional 70 independent analytical per-arm dry allocation, fluid/annulus and one-owner checks. 11 malformed or missing allocation case controls refuse; exact different source hash refuses before worker. No scalar stress or code ratio, finite-friction/history, arbitrary unsupported branching, local tee mechanics or engineering approval. Ordinary source Run remains HOLD.

UI: Native project comparison → explicit rigid body named case snapshots → optional JSON review (required for shared tee) → confirm → review → run. The exact source-specific synthetic review is in `tests/fixtures/uxml/pts-shared-tee-named-cases/owner-review.json`; it must not be used for other models. Use only reviewed physical values.

Replays:
`node scripts/replay-pts-shared-tee-named-cases.mjs ../pts-audit`
`node scripts/replay-pts-shared-tee-source-route.mjs ../pts-audit`
`node --test tests/sketcher-native-shared-tee-named-cases.test.js`
