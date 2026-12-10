import { solveSupportLoadsCached } from './supportLoadCache.js';
import { round } from './segmentMass.js';

const METHODS = Object.freeze([
  { id: 'EQUAL_SHARE', key: 'equalShare_N' },
  { id: 'THREE_MOMENT', key: 'threeMoment_N' },
  { id: 'FRAME', key: 'frame_N' },
]);

/**
 * Every support-load method on the same model, one row per support, each method's
 * difference against the frame (stiffness) result. A row is outside the tolerance
 * when |method − frame| > tolerance % × max(|frame|, small-load floor), so a support
 * carrying almost nothing is judged in newtons, not in percent (as LOADCALC's Accuracy step).
 */
export function compareSupportLoadMethods(model = {}, { verticalAxis = 'Z', weightDefaults = null, tolerancePct = 10, smallLoadFloor_N = 500 } = {}) {
  const results = Object.fromEntries(METHODS.map((m) => [m.id, solveSupportLoadsCached(model, { method: m.id, verticalAxis, weightDefaults })]));
  const byNode = (id) => new Map(results[id].supportReactions.map((r) => [r.nodeId, r]));
  const lookup = Object.fromEntries(METHODS.map((m) => [m.id, byNode(m.id)]));
  const rows = (model.supports || []).map((support) => {
    const value = (id) => lookup[id].get(support.nodeId)?.reaction_N ?? null;
    const frame = value('FRAME');
    const row = { supportId: support.id, nodeId: support.nodeId, type: support.type, notVertical: lookup.FRAME.get(support.nodeId)?.notVertical ?? false };
    for (const m of METHODS) row[m.key] = value(m.id);
    for (const m of METHODS.slice(0, 2)) {
      const v = row[m.key], base = m.key.replace('_N', '');
      if (v === null || frame === null) { row[`${base}VsFrame_pct`] = null; row[`${base}Outside`] = null; continue; }
      row[`${base}VsFrame_pct`] = Math.abs(frame) >= 1 ? round(100 * (v - frame) / Math.abs(frame), 2) : null;
      row[`${base}Outside`] = Math.abs(v - frame) > (tolerancePct / 100) * Math.max(Math.abs(frame), smallLoadFloor_N);
    }
    return row;
  });
  const count = (key) => rows.filter((r) => r[key] === true).length;
  return {
    tolerancePct, smallLoadFloor_N, verticalAxis, rows,
    outside: { equalShare: count('equalShareOutside'), threeMoment: count('threeMomentOutside') },
    totals: Object.fromEntries(METHODS.map((m) => [m.key, results[m.id].summary.totalReaction_N])),
    results,
  };
}
