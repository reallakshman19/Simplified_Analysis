import { DOF_KEYS, explicitFlags, supportKind } from '../model/supportPresets.js';
import { HANGER_PRESET } from '../view/supportTool.js';

const number = (v) => (v === null || v === '' || v === undefined ? null : Number.isFinite(Number(v)) ? Number(v) : undefined);

/**
 * One edit from the support editor (step S4a), applied to a store node; returns the new node.
 * patch: type ('' for none, anchor, rest, guide, spring); restraint ({x: true, ...} sets those
 * flags, null goes back to the preset); spring_N_per_mm, spring_preload_N (installed load, N),
 * gap_mm, frictionFactor (null clears).
 * Changing the type goes back to the new type's preset. Elbows and tees keep their own type.
 */
export function applySupportEdit(node, patch = {}) {
  let next = { ...node };
  if ('type' in patch) {
    const hanger = patch.type === HANGER_PRESET;
    const kind = hanger ? 'spring' : supportKind(patch.type) ? String(patch.type).toLowerCase() : '';
    const ownType = !node.type || node.type === 'free' || supportKind(node.type);
    next = { ...next, supportType: kind, restraint: {} };
    if (ownType) next.type = kind || 'free';
    if (hanger) next.springMount = 'hanger';
    else delete next.springMount;
    if (kind !== 'anchor') delete next.anchorSpringRates;
    if (next.type !== 'anchor') { delete next.nozzle; delete next.imposedMovement_in; }
  }
  if ('supportTag' in patch) next.supportTag = String(patch.supportTag ?? '').trim();
  if ('restraint' in patch) {
    const set = patch.restraint === null ? {} : { ...explicitFlags(next.restraint), ...explicitFlags(patch.restraint) };
    next.restraint = Object.fromEntries(DOF_KEYS.filter((k) => k in set).map((k) => [k, set[k]]));
  }
  if (supportKind(next.supportType || next.type) === 'anchor' && patch.anchorSpringRates) {
    const rates = { ...next.anchorSpringRates };
    for (const axis of DOF_KEYS) {
      if (!(axis in patch.anchorSpringRates)) continue;
      const rate = number(patch.anchorSpringRates[axis]);
      if (rate === null || rate >= 0) rates[axis] = rate;
    }
    next.anchorSpringRates = rates;
  }
  for (const key of ['spring_N_per_mm', 'spring_preload_N', 'gap_mm', 'frictionFactor']) {
    if (!(key in patch)) continue;
    const raw = patch[key];
    if (key.startsWith('spring_') && raw != null && typeof raw !== 'number' && typeof raw !== 'string') continue;
    const value = number(raw);
    if (value === undefined || (value !== null && (value < 0 || (key === 'spring_N_per_mm' && value === 0)))) continue;
    next[key] = value;
  }
  return next;
}
