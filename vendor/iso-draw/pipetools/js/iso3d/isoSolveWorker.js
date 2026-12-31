/** Dedicated isolated Web Worker for 3D Iso Draw solvers (zero link to network3d). */

import { runIsoSolver } from '../../../src/iso3d/isoSolverCompiler.js';
import { projectIsoSolveResult } from '../../../src/iso3d/isoResultProjection.js';
import { projectIsoCaseResults } from '../../../src/iso3d/isoCaseResultProjection.js';

globalThis.addEventListener('message', async (event) => {
  const { id, inputFingerprint, kind = 'solve', doc, solverMode, solverConfig, componentRows, rustRequest, profileVersion } = event.data ?? {};
  const start = performance.now();
  try {
    if (kind==='solve' && profileVersion==='iso-rust-v1.3-reference') {
      if(!rustRequest)throw Error('Rust cold reference HOLD · missing explicit reviewed request (no fallback)');
      const {runIsoRustReference}=await import('./isoRustRun.js');
      const result=await runIsoRustReference(doc,solverConfig,rustRequest);
      globalThis.postMessage({id,inputFingerprint,kind,ok:true,...result,elapsedMs:performance.now()-start});
      return;
    }
    const mode = kind === 'preview' ? 'gc3d-cantilever' : solverMode;
    const out = runIsoSolver(doc, mode, solverConfig, { componentRows: componentRows ?? [] });
    const cases = projectIsoCaseResults(out);
    const projected = cases
      ? [cases.OPE1, cases.OPE, cases.SUS].find(c => c?.ok) ?? cases.SUS
      : projectIsoSolveResult(out);
    globalThis.postMessage({
      id,
      inputFingerprint,
      kind,
      ok: true,
      out,
      projected,
      cases,
      elapsedMs: performance.now() - start,
    });
  } catch (err) {
    globalThis.postMessage({ id, inputFingerprint, kind, ok: false, error: err?.message || String(err) });
  }
});
