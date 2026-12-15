import { solveFrameSupportLoads } from '../solvers/frameSupportLoads.js';

/**
 * WT-01 SP-06: the installed (cold) load that makes a variable spring carry its share of the
 * weight. The weight case is solved with this spring held rigid (its rate and preload removed);
 * the vertical reaction there is the preset. Other springs keep their own rate and preset.
 * Returns {preload_N, status, message}.
 */
export function weightCarryingPreload(model, nodeId, verticalAxis = 'Z') {
  const targets = (model?.supports || []).filter((s) => s.nodeId === nodeId && String(s.type).toLowerCase() === 'spring');
  if (!targets.length) return { preload_N: null, status: 'UNDEFINED', message: `No spring support at ${nodeId}.` };
  const ids = new Set(targets.map((s) => s.id));
  const rigid = { ...model, supports: model.supports.map((s) => (ids.has(s.id) ? { ...s, spring_N_per_mm: null, spring_preload_N: null } : s)) };
  const result = solveFrameSupportLoads(rigid, { verticalAxis });
  const rows = (result.supportReactions || []).filter((r) => ids.has(r.supportId));
  if (!rows.length || rows.some((r) => r.incomplete || !Number.isFinite(r.knownReaction_N)))
    return { preload_N: null, status: 'UNDEFINED', message: 'The weight case could not be solved with the spring held rigid; check sizes and supports.' };
  const preload = rows.reduce((t, r) => t + r.knownReaction_N, 0);
  if (!(preload > 0)) return { preload_N: null, status: 'UNDEFINED', message: `With the spring held rigid it would pull the pipe down (${Math.round(-preload)} N); no preset was set.` };
  return { preload_N: Math.round(preload), status: 'CALCULATED', message: `Installed load set to carry the weight with the spring held rigid: ${Math.round(preload)} N.` };
}
