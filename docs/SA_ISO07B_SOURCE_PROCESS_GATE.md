# ISO07B.4.1 — PCD import-gate correction
Hosted #147 exact candidate failed the existing architecture guard in pcd-hand-cases.test.js: direct materialCurves/materialProps vendor imports in ptsSourceProcessBasis.js. The PCD API already re-exports those identical objects and interpolation function. Route the opt-in implementation through that established gate; no algorithm, source setting, numerical tolerance, solver-default or test-guard change. Original #147 hosted failure retained; successor needs independent hosted validation.
#146 PR safety timed out waiting for a PDF download unrelated to contact; the exact push safety and integrated 14/14 passed, including the PDF browser test and the new contact test. Retrying only the failed exact PR safety job, no tolerance or code changes. No historical failure relabeled pass before retry completes.

Local check:pcd 18/18, including unchanged vendor import fence; source-process and rest focused 6/6.
