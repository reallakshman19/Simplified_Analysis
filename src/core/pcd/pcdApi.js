/**
 * The one gate into the vendored PipeComponentData copy (src/vendors/pcd), step S2 of
 * docs/PLAN_3D_ONE_TAB_2026-12-10.md. Nothing else imports from the vendor folder, so a
 * re-vendor or a trap guard changes one file.
 *
 * - Data and parsing (used since 2026-06): createPipeDataDb, fromCsv, enrichWithPipeData,
 *   resolveConnectivity, toCanonicalGeometry.
 * - Solvers (used from S3): runPcdSolver(id, input, options) on one shared engine.
 *   Ids: 'spatial-frame-3d', 'piping-load-cases', 'physical-flexibility-3d',
 *   'physical-flexibility-cases'. Results are pipetools-solver-result/v2; PARTIAL is common and
 *   is not a failure. See src/vendors/pcd/README-VENDOR.md for the traps to guard.
 */
import {
  createPipeDataDb, fromCsv, enrichWithPipeData, resolveConnectivity, toCanonicalGeometry,
} from '../../vendors/pcd/src/index.js';
import { createDefaultEngine } from '../../vendors/pcd/src/engine/index.js';

export { createPipeDataDb, fromCsv, enrichWithPipeData, resolveConnectivity, toCanonicalGeometry };

export const PCD_UPSTREAM = Object.freeze({ repo: 'reallakshman19/PipeComponentData', commit: '85e2c1ae0c49703ebbe3e23ae42942852d24ba7d' });

let engine = null;
const pcdEngine = () => (engine ??= createDefaultEngine());

/** Run a PCD solver. `options.assets` carries catalog rows (pipeRows, componentRows). */
export function runPcdSolver(solverId, input, options = {}) {
  return pcdEngine().runSolver(solverId, input, options);
}

/** The solver ids this PCD copy registers. */
export function pcdSolverIds() {
  const { registry } = pcdEngine();
  return registry.listSolvers().map((solver) => solver.id).sort();
}
