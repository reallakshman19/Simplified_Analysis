import { solve3DSimplifiedSupportLoads } from './supportLoadSolver.js';
import { solveThreeMomentSupportLoads } from './threeMomentSupportLoads.js';

// Support-load methods offered side by side in 3D Calc. The user picks one;
// nothing switches method on its own.
export const SUPPORT_LOAD_METHODS = Object.freeze([
  Object.freeze({ id: 'EQUAL_SHARE', label: 'Equal share', note: "Each pipe's weight is split equally between its supported ends. Quick to check by hand; no span continuity." }),
  Object.freeze({ id: 'THREE_MOMENT', label: 'Three-moment (continuous span)', note: 'From LOADCALC: each line is a continuous beam over its vertical supports, on plan length; a rest support that would pull down is released.' }),
]);
export const DEFAULT_SUPPORT_LOAD_METHOD = 'EQUAL_SHARE';
export const VERTICAL_AXES = Object.freeze(['Z', 'Y', 'X']);

export function solveSupportLoads(model = {}, { method = DEFAULT_SUPPORT_LOAD_METHOD, verticalAxis = 'Z' } = {}) {
  if (method === 'THREE_MOMENT') return solveThreeMomentSupportLoads(model, { verticalAxis });
  if (method === 'EQUAL_SHARE') return { ...solve3DSimplifiedSupportLoads(model), verticalAxis: null };
  throw new RangeError(`Unknown support-load method: ${method}.`);
}
