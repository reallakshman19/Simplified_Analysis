/**
 * Frame (PCD): the weight-case support loads from PipeComponentData's spatial frame
 * (step S3 of docs/PLAN_3D_ONE_TAB_2026-12-10.md). It runs in the 3D Calc worker
 * (run/tasks.js), so the PCD copy never loads on the main thread.
 *
 * The 3D Calc model is built into frame input by frameSupportLoads.js, the same builder as
 * Simplified's own frame, which guards PCD's silent traps:
 * - restraint is given per direction, and an anchor holds all six (PCD's per-direction flags
 *   override its ANCHOR preset);
 * - every segment carries its own mass from segmentMass.js, so PCD's "no density = no weight"
 *   cannot happen;
 * - E is explicit, thermal strain is zero and thermal is off (weight case only; no °F inputs);
 * - every segment is a straight PIPE between its end points (bends are chords, as BM-02);
 * - gravity follows the chosen vertical axis.
 */
import { runPcdSolver } from '../../core/pcd/pcdApi.js';
import { solveFrameSupportLoads } from './frameSupportLoads.js';

export const PCD_FRAME_METHOD_ID = 'SL-F-PCD-SPATIAL-FRAME-WEIGHT';

/** PCD repeats a note once per segment ("S1: Poisson ratio…"); keep one of each. */
function plainNotes(warnings = []) {
  return [...new Set(warnings.map((w) => String(w).replace(/^[\w.-]+: (?=(Poisson|Material) )/u, '')))];
}

export const PCD_FRAME_ENGINE = Object.freeze({
  methodId: PCD_FRAME_METHOD_ID,
  exactRigids: true,
  upstreamMethod: 'PipeComponentData spatial-frame-3d',
  solve(geometry, settings) {
    const run = runPcdSolver('spatial-frame-3d', { geometry, settings });
    const results = run.results || {};
    return {
      status: run.status === 'UNDEFINED' || !results.nodeResults ? 'UNDEFINED' : run.status,
      warnings: plainNotes(run.warnings),
      nodeResults: results.nodeResults || {},
      freeForceResidualN: results.freeResidualMax ?? null,
    };
  },
});

export function solvePcdFrameSupportLoads(model = {}, { verticalAxis = 'Z' } = {}) {
  return solveFrameSupportLoads(model, { verticalAxis, engine: PCD_FRAME_ENGINE });
}
