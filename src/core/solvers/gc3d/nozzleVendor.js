/**
 * Vendor allowable comparison at a 3D Calc nozzle (split from nozzleCheck.js in step S9a).
 * From Pipe Solver › Equipment Loads: how the ratios combine (max, linear sum or SRSS) and
 * signed limits (a different limit for a load in the negative direction of its global axis).
 * Loads the method gives only as magnitudes are compared with the smaller of the two limits.
 */
import { vendorInteraction } from '../equipment/equipmentLoads.js';

export const NOZZLE_ALLOWABLE_KEYS = Object.freeze(['F_r', 'V_L', 'V_C', 'M_L', 'M_C', 'M_T']);
export const INTERACTION_METHODS = Object.freeze(['max', 'linear', 'srss']);
export const INTERACTION_LABELS = Object.freeze({ max: 'Largest ratio', linear: 'Sum of ratios', srss: 'Root sum of squares' });
// vendorInteraction names: F_l = V_L, F_c = V_C, M_r = M_T, M_l = M_L, M_c = M_C.
const RENAME = Object.freeze({ F_r: 'F_r', V_L: 'F_l', V_C: 'F_c', M_T: 'M_r', M_L: 'M_l', M_C: 'M_c' });
const BACK = Object.freeze(Object.fromEntries(Object.entries(RENAME).map(([k, v]) => [v, k])));

/**
 * @param nozzle nozzleOf result: allowables, allowablesNegative, interaction
 * @param local magnitudes; signedLocal the same with signs when the method keeps them, else null
 */
export function compareVendor(nozzle, local, signedLocal = null) {
  const given = Object.keys(nozzle.allowables);
  const method = nozzle.interaction !== 'max' ? { method: nozzle.interaction } : {}; // keep the old shape for 'max'
  if (!given.length) return { ratio: null, ratios: {}, compared: [], ...method, status: 'NOT_GIVEN' };
  const neg = nozzle.allowablesNegative || {};
  const values = {}, allow = {}, notes = [];
  for (const k of given) {
    const plus = nozzle.allowables[k], minus = neg[k] ?? null;
    if (minus === null) { values[RENAME[k]] = local[k]; allow[RENAME[k]] = plus; continue; }
    if (signedLocal && Number.isFinite(signedLocal[k])) { values[RENAME[k]] = signedLocal[k]; allow[RENAME[k]] = { positive: plus, negative: minus }; continue; }
    values[RENAME[k]] = local[k]; allow[RENAME[k]] = Math.min(plus, minus);
    notes.push(k);
  }
  const out = vendorInteraction(values, allow, nozzle.interaction);
  return {
    ratio: out.ratio, ratios: Object.fromEntries(Object.entries(out.ratios).map(([k, v]) => [BACK[k], v])),
    compared: given, ...method,
    ...(notes.length ? { smallerLimitUsed: notes } : {}),
    status: out.ratio === null ? 'NOT_QUALIFIED' : out.ratio <= 1 ? 'PASS' : 'FAIL',
  };
}
