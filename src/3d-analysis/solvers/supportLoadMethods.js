import { solve3DSimplifiedSupportLoads } from './supportLoadSolver.js';
import { solveThreeMomentSupportLoads } from './threeMomentSupportLoads.js';
import { solveFrameSupportLoads } from './frameSupportLoads.js';
import { applyWeightDefaults } from './weightDefaults.js';
import { pendingSupportLoads } from './pendingSupportLoads.js';

// Support-load methods offered side by side in 3D Calc. The user picks one;
// nothing switches method on its own. A `background` method runs in the 3D Calc worker
// (run/tasks.js); on the main thread solveSupportLoads gives its "running" rows.
export const SUPPORT_LOAD_METHODS = Object.freeze([
  Object.freeze({ id: 'EQUAL_SHARE', label: 'Equal share', note: "Each pipe's weight is split equally between its ends on supports that carry weight. Quick to check by hand; no span continuity." }),
  Object.freeze({ id: 'THREE_MOMENT', label: 'Three-moment (continuous span)', note: 'From LOADCALC: each line is a continuous beam over its vertical supports, on plan length; a rest support that would pull down is released.' }),
  Object.freeze({ id: 'FRAME_PCD', label: 'Frame (PCD)', background: 'pcd-frame-support-loads', note: 'The PipeComponentData 3D frame solve of the weight case, run in the background: same supports and weights as Frame. Supports are two-way; one that pulls down is flagged.' }),
  Object.freeze({ id: 'LOAD_CASES_PCD', label: 'Load cases (PCD): rests lift off, friction', background: 'pcd-load-case-support-loads', note: 'PipeComponentData load cases SUS, OPE and OCC in the background. Rests and guides push up only, so the pipe can lift off. The support editor sets gaps and friction coefficients. The toolbar toggles friction. Support load = SUS.' }),
  Object.freeze({ id: 'FLEX_PCD', label: 'Flexibility (PCD): force method', background: 'pcd-flex-support-loads', note: 'PipeComponentData physical flexibility (force method) on the same cases and elbows as Load cases (PCD), in the background. No contact: rests hold both ways; one the model needs to pull down is flagged (the pipe lifts off there). Support load = SUS.' }),
  Object.freeze({ id: 'FRAME', label: 'Frame (stiffness solve)', note: 'A 3D frame solve of the weight case: each pipe bends with its own stiffness. Supports are two-way and hold only the directions they declare; one that pulls down is flagged.' }),
]);
export const DEFAULT_SUPPORT_LOAD_METHOD = 'THREE_MOMENT'; // owner, 2026-12-06: three-moment by default; equal share and frame stay selectable
export const VERTICAL_AXES = Object.freeze(['Z', 'Y', 'X']);

export const isBackgroundSupportLoadMethod = (id) => SUPPORT_LOAD_METHODS.some((m) => m.id === id && m.background);
/** The worker task (run/tasks.js) behind a background method. */
export const backgroundTaskOf = (id) => SUPPORT_LOAD_METHODS.find((m) => m.id === id)?.background || null;

function solveWith(method, model, verticalAxis) {
  if (method === 'FRAME_PCD') return pendingSupportLoads(model, { methodId: 'SL-F-PCD-SPATIAL-FRAME-WEIGHT', label: 'Frame (PCD)', verticalAxis });
  if (method === 'FLEX_PCD') return pendingSupportLoads(model, { methodId: 'SL-F-PCD-PHYSICAL-FLEXIBILITY', label: 'Flexibility (PCD)', verticalAxis });
  if (method === 'LOAD_CASES_PCD') return pendingSupportLoads(model, { methodId: 'SL-F-PCD-PIPING-LOAD-CASES', label: 'Load cases (PCD)', verticalAxis });
  if (method === 'THREE_MOMENT') return solveThreeMomentSupportLoads(model, { verticalAxis });
  if (method === 'FRAME') return solveFrameSupportLoads(model, { verticalAxis });
  if (method === 'EQUAL_SHARE') return { ...solve3DSimplifiedSupportLoads(model, { verticalAxis }), verticalAxis: null };
  throw new RangeError(`Unknown support-load method: ${method}.`);
}

/**
 * weightDefaults: { enabled, fluidDensity_kg_m3, ratingClass, valveType, flangeType }; off when absent.
 * cases (Load cases (PCD) only; read in the worker): { params, movements_in, occasional }.
 */
export function solveSupportLoads(model = {}, { method = DEFAULT_SUPPORT_LOAD_METHOD, verticalAxis = 'Z', weightDefaults = null } = {}) {
  return withWeightDefaults((m, axis) => solveWith(method, m, axis), model, { verticalAxis, weightDefaults });
}

/** Weight defaults around any support-load solve (shared with the worker task). */
export function withWeightDefaults(solve, model, { verticalAxis = 'Z', weightDefaults = null, respectPtsSourceBodies=false } = {}) {
  if (!weightDefaults?.enabled) return { ...solve(model, verticalAxis), defaultsUsed: [] };
  const filled = applyWeightDefaults(model, {...weightDefaults,respectPtsSourceBodies});
  const result = solve(filled.model, verticalAxis);
  return { ...result, defaultsUsed: filled.defaultsUsed, diagnostics: [...filled.diagnostics, ...result.diagnostics] };
}
