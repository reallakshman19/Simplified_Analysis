import { drawingAxis, drawingSide } from './isoDrawingAxes.js';
import { isoVerticalSupport } from './isoVerticalSupport.js';

const AXES = ['X', 'Y', 'Z'];
export const supportSideLabel = (axis, sign, up) => (drawingSide(axis, sign, up) < 0 ? '−' : '+') + drawingAxis(axis, up);

// A side is named for the displacement that meets its stop. The solver's
// inward normal has the opposite sign.
export function defaultSupportClearances(preset, tangent, legacyGuide = false) {
  const vertical = isoVerticalSupport(preset);
  const transverse = AXES.filter(axis => axis !== tangent);
  return [
    ...(vertical ? [{ role:'rest', axis:'Z', neg:0, pos:vertical.liftOff ? 'free' : 0 }] : []),
    ...((preset === 'GUIDE' || preset === 'GUIDE_STOP' || vertical?.guide)
      ? transverse.filter(axis => axis !== 'Z' || preset === 'GUIDE' && legacyGuide).map(axis => ({ role:'guide', axis, neg:0, pos:0 })) : []),
    ...(preset === 'STOP' || preset === 'GUIDE_STOP' || vertical?.stop ? [{ role:'stop', axis:tangent, neg:0, pos:0 }] : []),
  ].filter((row, i, all) => all.findIndex(other => other.axis === row.axis) === i);
}

export function supportClearances(node, preset, tangent) {
  const assigned = node?.meta?.isoSupport;
  if (assigned?.clearances) return assigned.clearances;
  return defaultSupportClearances(preset, tangent, true).map(row => {
    if (row.role !== 'rest' || row.pos !== 'free') return row;
    return { ...row, neg:node?.meta?.contacts?.find(c => c.axis === 'z')?.gapMm ?? 0 };
  });
}

export function resolveSupportClearances(preset, tangent, input, options = {}) {
  const current = defaultSupportClearances(preset, tangent);
  const legacy = defaultSupportClearances(preset, tangent, true);
  const matches = rows => rows.length === input?.length && rows.every((row, i) => row.axis === input[i]?.axis);
  const schema = matches(current) ? current : matches(legacy) ? legacy : null;
  if (!schema?.length) return { error:'The gap sides do not match this support and pipe axis.' };
  const valid = v => v === null || v === 'free' || Number.isFinite(v) && v >= 0;
  const restraint = {}, contacts = [];
  const clearances = schema.map((row, i) => ({ ...row, neg:input[i].neg, pos:input[i].pos }));
  for (const { axis, role, neg, pos } of clearances) {
    if (!valid(neg) || !valid(pos)) return { error:'Enter a nonnegative gap, Free, or Unset for each side.' };
    if (role === 'rest' && schema[0].pos === 'free' && (pos !== 'free' || neg === 'free')) return { error:'A rest requires a bearing side and allows lift-off.' };
    const key = axis.toLowerCase();
    const frictionCoefficient = role === 'rest' ? options.mappedRestFriction ?? 0 : options.sideFriction?.[role] ?? 0;
    const normalStiffnessNPerMm = role === 'rest' ? options.normalStiffnessNPerMm : null;
    const properties = { frictionCoefficient, ...(normalStiffnessNPerMm != null ? { normalStiffnessNPerMm } : {}) };
    if (neg === 0 && pos === 0) {
      // A single signed normal models a closed two-way restraint without competing reactions at one plane.
      if (frictionCoefficient > 0 || role === 'rest' && options.mappedRestFriction != null && normalStiffnessNPerMm != null) {
        contacts.push({ id:`${options.nodeId}:${axis}:bilateral`, nodeId:options.nodeId, axis:key, sign:1, gapMm:0, bilateral:true, ...properties });
      } else restraint[key] = true;
      continue;
    }
    for (const [sign, gap] of [[-1, neg], [1, pos]]) {
      if (!Number.isFinite(gap)) continue;
      contacts.push({ id:`${options.nodeId}:${axis}:${sign}`, nodeId:options.nodeId, axis:key, sign:-sign, gapMm:gap, ...properties });
    }
  }
  return { clearances, restraint, contacts };
}

export function supportClearanceLabels(row, up) {
  const { axis, neg, pos } = row;
  const values = [-1, 1].map(sign => [drawingSide(axis, sign, up), sign < 0 ? neg : pos]).sort((a, b) => a[0] - b[0]);
  const dimension = value => value === null ? 'unset' : `${value} mm`;
  if (neg === pos && neg !== 'free') return [`±${drawingAxis(axis, up)} ${dimension(neg)}`];
  return values.filter(([, value]) => value !== 'free').map(([sign, value]) =>
    `${sign < 0 ? '−' : '+'}${drawingAxis(axis, up)} ${dimension(value)}`);
}
