import { automaticIsoRouteAxis } from '../../../src/iso3d/isoAutomaticRouteAxis.js';
import { axisVector } from '../../../src/iso3d/isoRouteModel.js';

export const UNIT_MM = { mm:1, m:1000, in:25.4, ft:304.8 };
export const roundIsoLength = mm => Number(mm.toFixed(3));
export const toRangeUnit = (mm, unit) => {
  const scale = UNIT_MM[unit] ?? 1;
  return String(Number((mm / scale).toFixed(3 + Math.ceil(Math.log10(scale)))));
};
export const fromLengthInput = (value, unit) => String(value ?? '').trim() ? Number(value) * (UNIT_MM[unit] ?? 1) : NaN;
export const fromRangeUnit = iso => fromLengthInput(iso.rangeLengthInput, iso.rangeUnit);

export function isoBottomTarget(iso) {
  const { doc } = iso;
  const node = doc.nodes.find(n => n.id === (iso.extendNodeId ?? doc.selectedNodeId ?? doc.activeNodeId));
  const tool = iso.drawToolArmed ? iso.drawType : 'PIPE';
  const segment = doc.selectedNodeId || (iso.drawToolArmed && tool === 'PIPE')
    ? null : doc.segments.find(s => s.id === doc.selectedSegmentId);
  return { node, segment, tool };
}

export const resolveIsoRouteAxis = (iso, nodeId) =>
  iso.lockedAxis==='AUTO' ? automaticIsoRouteAxis(iso.doc,nodeId) : iso.lockedAxis;

export function rangeBoundsMm(...lengths) {
  const values = lengths.filter(v => Number.isFinite(v) && v > 1);
  return { min:Math.min(100, ...values), max:Math.max(6000, Math.ceil(Math.max(0, ...values) * 1.5 / 500) * 500) };
}

export function previewRangeInput(iso) {
  const len = fromRangeUnit(iso);
  if (!iso.editMode || !iso.drawToolArmed || iso.inputMode === 'XYZ' || !Number.isFinite(len) || len <= 1) return null;
  const { node } = isoBottomTarget(iso);
  const axis = resolveIsoRouteAxis(iso,node?.id);
  const dir = axisVector(axis);
  if (!node || !dir) return null;
  const from = [node.x,node.y,node.z];
  return { kind:'leg', fromNodeId:node.id, from, to:from.map((v,i)=>v+dir[i]*len), axis, lengthMm:len };
}

export function updateRangeInput(iso, value) {
  const next = { ...iso, rangeLengthInput:String(value), reroutePreview:null };
  return { ...next, dragPreview:previewRangeInput(next) };
}
