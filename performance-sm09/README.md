# SM09 Engineering Table paired benchmark

This is a separate hosted diagnostic, not a solver or deployment gate. Both static app builds are pinned independently of the checkout containing this test:

- SM06 baseline: `24d1772fa2b3617e22765231794471311567c1fe`, tree `7b5d16b76121c46f5c2c4a3b2be5e605b2bba5a0`.
- SM07 candidate: `78f732303482238cd75a6f1373cd1f48f3682ceb`, tree `3f7475c3eb11dc7a8887e8e3b15e30a4b40a784c`.

One fresh browser context per variant, sequential on the same runner per size. The 10,000-member pair reverses execution order; both other tiers run baseline first. A synthetic native file uses 50-member independent straight routes, interleaved line IDs, mixed type strings, varied known/blank/zero properties and reversed document order. It is not a plant or solver qualification case.

Each variant performs 100 real, locator-driven table operations over 10 cycles, plus cold table mount recorded separately. Ordered visible IDs, row total, page, selection, and 14 common cells per row are checked in 101 snapshots. The separate oracle has no app imports; the parity comparison uses raw DOM cells, not the app's row generation code. The additional SM07 provenance column is intentionally not part of common-cell parity. SHA-256 of the entire model before/after and reference/revision/history equality after every operation prove these read-only operations did not edit the model.

Report action latency (including Playwright transport), settled latency (two animation frames), first-use and repeated action-key samples, CDP sampled JavaScript heap, task/script/layout/style metrics, actual rendered rows and MutationObserver DOM update batches/row additions/removals. These are not internal React render invocations, GC-free heap consumption or a hard desktop SLA. No percentage claim without matching `pair.json`. The existing SK19 workflow and test remain untouched.

`SM09_SIZE`, `SM09_BASELINE_URL`, `SM09_CANDIDATE_URL`, `SM09_OUTPUT` feed the separate Playwright configuration. The GitHub workflow builds the exact pair, verifies both tree identities, and uploads raw per-operation rows, hashes, partial logs on failure, static checksums, machine/browser witnesses and final screenshots. An absent `pair.json` is incomplete, not a pass. A hosted workflow may supply useful evidence even if browser execution is unavailable locally.

Original pre-correction pair (same 100-operation contract) completed 3/3 hosted at run 52152445298; this rerun pins the corrected SM07 candidate, not a renamed earlier result.
