import { solve3DSimplifiedSupportLoads } from './supportLoadSolver.js';
import { solveThreeMomentSupportLoads } from './threeMomentSupportLoads.js';
import { solveFrameSupportLoads } from './frameSupportLoads.js';
import { applyWeightDefaults } from './weightDefaults.js';

// Support-load methods offered side by side in 3D Calc. The user picks one;
// nothing switches method on its own.
export const SUPPORT_LOAD_METHODS = Object.freeze([
  Object.freeze({ id: 'EQUAL_SHARE', label: 'Equal share', note: "Each pipe's weight is split equally between its supported ends. Quick to check by hand; no span continuity." }),
  Object.freeze({ id: 'THREE_MOMENT', label: 'Three-moment (continuous span)', note: 'From LOADCALC: each line is a continuous beam over its vertical supports, on plan length; a rest support that would pull down is released.' }),
  Object.freeze({ id: 'FRAME', label: 'Frame (stiffness solve)', note: 'A 3D frame solve of the weight case: each pipe bends with its own stiffness. Supports are two-way and hold only the directions they declare; one that pulls down is flagged.' }),
]);
export const DEFAULT_SUPPORT_LOAD_METHOD = 'THREE_MOMENT'; // owner, 2026-12-06: three-moment by default; equal share and frame stay selectable
export const VERTICAL_AXES = Object.freeze(['Z', 'Y', 'X']);

function solveWith(method, model, verticalAxis) {
  if (method === 'THREE_MOMENT') return solveThreeMomentSupportLoads(model, { verticalAxis });
  if (method === 'FRAME') return solveFrameSupportLoads(model, { verticalAxis });
  if (method === 'EQUAL_SHARE') return { ...solve3DSimplifiedSupportLoads(model), verticalAxis: null };
  throw new RangeError(`Unknown support-load method: ${method}.`);
}

/** weightDefaults: { enabled, fluidDensity_kg_m3, ratingClass, valveType, flangeType }; off when absent. */
export function solveSupportLoads(model = {}, { method = DEFAULT_SUPPORT_LOAD_METHOD, verticalAxis = 'Z', weightDefaults = null } = {}) {
  if (!weightDefaults?.enabled) return { ...solveWith(method, model, verticalAxis), defaultsUsed: [] };
  const filled = applyWeightDefaults(model, weightDefaults);
  const result = solveWith(method, filled.model, verticalAxis);
  return { ...result, defaultsUsed: filled.defaultsUsed, diagnostics: [...filled.diagnostics, ...result.diagnostics] };
}
