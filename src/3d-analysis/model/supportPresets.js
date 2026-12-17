/**
 * What each support type holds (step S4a of docs/PLAN_3D_ONE_TAB_2026-12-10.md).
 * A flag the user set always wins; a flag that is not set takes the type's preset.
 * Same meaning as PCD's supportPresets.js: a guide holds the two translations across the pipe.
 *   anchor - all six directions
 *   rest   - vertical only ('support' is the Sketcher's name for a rest)
 *   guide  - vertical and sideways across the pipe; on a riser, the two horizontals only
 *   spring - vertical, through a spring rate in the frame solves; the other methods
 *            treat it as a rest (the load a spring hanger is sized for)
 */
export const DOF_KEYS = Object.freeze(['x', 'y', 'z', 'rx', 'ry', 'rz']);
export const SUPPORT_KINDS = Object.freeze(['anchor', 'rest', 'guide', 'spring']);
const AXES = ['x', 'y', 'z'];

export function supportKind(type) {
  const t = String(type ?? '').trim().toLowerCase();
  if (t === 'support') return 'rest';
  return SUPPORT_KINDS.includes(t) ? t : null;
}

function flag(value) {
  if (typeof value === 'boolean') return value;
  const t = String(value ?? '').trim().toLowerCase();
  if (['true', 'yes', 'y', '1'].includes(t)) return true;
  if (['false', 'no', 'n', '0'].includes(t)) return false;
  return null;
}

/** Only the flags the user set (true or false); the rest are left out for the preset. */
export function explicitFlags(raw) {
  const out = {};
  for (const k of DOF_KEYS) { const b = flag(raw?.[k]); if (b !== null) out[k] = b; }
  return out;
}

// Immutable segment array index shared across all support derivations.
const incidentCache=new WeakMap();
export function incidentSupportSpans(segments,nodeId){let index=incidentCache.get(segments);if(!index){index=new Map();for(const s of segments)for(const id of new Set([s.startNode,s.endNode])){if(!index.has(id))index.set(id,[]);index.get(id).push(s);}incidentCache.set(segments,index);}return index.get(nodeId)||[];}
/** Main global axis of each pipe that meets the node. pointOf(id) gives [x, y, z]. */
export function pipeAxesAt(nodeId, segments = [], pointOf = () => null) {
  const axes = new Set();
  for (const s of incidentSupportSpans(segments,nodeId)) {
    const a = pointOf(s.startNode), b = pointOf(s.endNode);
    if (!a || !b) continue;
    const d = AXES.map((_, i) => Math.abs((b[i] ?? 0) - (a[i] ?? 0)));
    const m = Math.max(...d);
    if (m > 1e-6) axes.add(AXES[d.indexOf(m)]);
  }
  return [...axes];
}

export function presetRestraint(type, { verticalAxis = 'Z', pipeAxes = [] } = {}) {
  const kind = supportKind(type), v = String(verticalAxis).toLowerCase();
  const held = new Set();
  if (kind === 'anchor') DOF_KEYS.forEach((k) => held.add(k));
  if (kind === 'rest' || kind === 'spring') held.add(v);
  if (kind === 'guide') {
    const riser = pipeAxes.length > 0 && pipeAxes.every((a) => a === v);
    if (!riser) held.add(v);
    for (const k of AXES) if (k !== v && !pipeAxes.includes(k)) held.add(k);
  }
  return Object.fromEntries(DOF_KEYS.map((k) => [k, held.has(k)]));
}

export const resolveRestraint = (type, raw, context) => ({ ...presetRestraint(type, context), ...explicitFlags(raw) });

/** Directions a rest or guide holds beyond its preset: they hold back heat growth. */
export function extraHeld(type, restraint, context) {
  const kind = supportKind(type);
  if (kind !== 'rest' && kind !== 'guide') return [];
  const preset = presetRestraint(type, context);
  return DOF_KEYS.filter((k) => restraint?.[k] === true && !preset[k]);
}
