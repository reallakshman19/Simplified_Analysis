import { DOF_KEYS, explicitFlags, supportKind } from '../model/supportPresets.js';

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
    const kind = supportKind(patch.type) ? String(patch.type).toLowerCase() : '';
    const ownType = !node.type || node.type === 'free' || supportKind(node.type);
    next = { ...next, supportType: kind, restraint: {} };
    if (ownType) next.type = kind || 'free';
    if (next.type !== 'anchor') { delete next.nozzle; delete next.imposedMovement_in; }
  }
  if ('restraint' in patch) {
    const set = patch.restraint === null ? {} : { ...explicitFlags(next.restraint), ...explicitFlags(patch.restraint) };
    next.restraint = Object.fromEntries(DOF_KEYS.filter((k) => k in set).map((k) => [k, set[k]]));
  }
  for (const key of ['spring_N_per_mm', 'spring_preload_N', 'gap_mm', 'frictionFactor']) {
    if (!(key in patch)) continue;
    const value = number(patch[key]);
    if (value === undefined || (value !== null && value < 0)) continue;
    next[key] = value;
  }
  return next;
}
