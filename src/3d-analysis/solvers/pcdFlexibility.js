/**
 * Flexibility (PCD): step S7 of docs/PLAN_3D_ONE_TAB_2026-12-10.md. PipeComponentData's physical
 * force-method solver ('physical-flexibility-cases') on the same frame, cases and elbows as
 * Load cases (PCD) (pcdLoadCases.js). It runs in the 3D Calc worker.
 * - It has no contact, so rests and guides hold both ways and their gap and friction are not used.
 *   (Given a contact it would drop the rest without a word, so the rests are made two-way here.)
 *   Where the model needs a rest to pull the pipe down, a real rest cannot: the pipe lifts off
 *   there, and Load cases (PCD) gives the loads with lift-off. That is noted per case.
 * - Code stress stays with Load cases (PCD): this solver reads the code inputs differently.
 * - consistency: the same frame solved by Load cases (PCD) with the same two-way rests, support
 *   by support. Both use PCD's property code, so this is a consistency check, not an independent one.
 */
import { solvePcdLoadCases } from './pcdLoadCases.js';

export const FLEX_METHOD_ID = 'SL-F-PCD-PHYSICAL-FLEXIBILITY';
const AXES = ['X', 'Y', 'Z'];
const REST_TYPES = new Set(['rest', 'support', 'guide']);
const PULL_N = 0.5;

/** The words for one pull-down (shown as a warning). */
export const pullDownMessage = (p) => `${p.caseId}: the model needs support ${p.supportId} to pull the pipe down ${Math.round(p.pull_N)} N. A rest cannot, so the pipe lifts off there; Load cases (PCD) gives the loads with lift-off.`;

/** Supports where the model needs a rest to pull the pipe down, per case. */
export function pullDowns(model, run, verticalAxis = 'Z') {
  const v = verticalAxis.toLowerCase(), V = verticalAxis.toUpperCase();
  const rests = new Set((model.supports || []).filter((s) => REST_TYPES.has(String(s.type || '').toLowerCase()) && s.restraint?.[v] === true && !(s.spring_N_per_mm > 0)).map((s) => s.id));
  return run.cases.flatMap((c) => c.rows.filter((r) => rests.has(r.supportId) && r.F_N[V] < -PULL_N).map((r) => ({ caseId: c.id, supportId: r.supportId, pull_N: -r.F_N[V] })));
}

function consistency(flex, frame) {
  const rows = [];
  for (const c of flex.cases) {
    const other = frame.cases.find((x) => x.id === c.id);
    for (const r of c.rows) {
      const q = other?.rows.find((x) => x.supportId === r.supportId);
      if (!q) continue;
      rows.push({ caseId: c.id, supportId: r.supportId, dF_N: Math.max(...AXES.map((a) => Math.abs(r.F_N[a] - q.F_N[a]))), dM_Nm: Math.max(...AXES.map((a) => Math.abs(r.M_Nm[a] - q.M_Nm[a]))), F_N: Math.hypot(...AXES.map((a) => r.F_N[a])) });
    }
  }
  return { rows, maxDF_N: Math.max(0, ...rows.map((r) => r.dF_N)), maxDM_Nm: Math.max(0, ...rows.map((r) => r.dM_Nm)) };
}

/**
 * @param {object} model 3D Calc model contract (mm)
 * @param {object} options as solvePcdLoadCases (code is not used); compare: also solve Load cases (PCD) with the same two-way rests
 */
export function solvePcdFlexibility(model = {}, { compare = true, ...options } = {}) {
  const shared = { ...options, code: null, twoWayRests: true };
  const run = solvePcdLoadCases(model, { ...shared, solverId: 'physical-flexibility-cases' });
  const out = { ...run, methodId: FLEX_METHOD_ID, basis: 'FLEXIBILITY_PCD_OPE', code: null, pullDowns: [] };
  if (run.status === 'UNDEFINED') return out;
  out.notes = ['Flexibility (PCD) has no contact: rests and guides hold both ways; their gap and friction are not used.', ...run.notes];
  out.pullDowns = pullDowns(model, run, options.verticalAxis);
  if (compare) {
    const frame = solvePcdLoadCases(model, shared);
    if (frame.status !== 'UNDEFINED') out.consistency = consistency(run, frame);
  }
  return out;
}
