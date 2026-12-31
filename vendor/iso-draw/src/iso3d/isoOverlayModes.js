/** Pure zero-DOM Input & Result Heatmap Overlay modes & floating SVG Legend builder for 3D Iso Draw. */

import { straightPipePressureDesign } from './solvers/engine/props/pressureDesign.js';
import { isoOverlayCategories } from './isoOverlayCategories.js';
import { describeIsoPressureInputs } from './isoPressureInputLabels.js';

export const ISO_COLOR_MODES = Object.freeze([
  ['stress', 'Stress ratio'],
  ['disp', 'Displacement'],
  ['temp', 'Operating Temp 1'],
  ['temp2', 'Operating Temp 2'],
  ['pressure', 'Internal Pressure'],
  ['material', 'Material'],
  ['wall', 'Code Wall %'],
]);

export const normalizeIsoOverlayMode = mode => ISO_COLOR_MODES.some(([id])=>id===mode) ? mode : 'stress';

const MISSING_COL = '#64748b';
const pressureUnit = (units) => units?.pressureUnit === 'bar' || units?.pressureUnit === 'psi' ? units.pressureUnit : 'MPa';
const pressureAs = (value, units) => value * ({ bar: 10, psi: 145.0377377, MPa: 1 }[pressureUnit(units)]);
const rounded = (value) => Number(value.toFixed(2));
const hasValue = v => (typeof v === 'number' || typeof v === 'string' && v.trim()) && Number.isFinite(Number(v));

export function isoInlineHardwareLabel(seg, lengthMm) {
  if (!['FLANGE', 'VALVE'].includes(seg.type)) return '';
  const length = Number.isFinite(lengthMm) && lengthMm > 0 ? `L ${rounded(lengthMm)} mm` : 'Length unset';
  const sourceMass = seg.meta?.massKg ?? seg.meta?.weightKg;
  const mass = hasValue(sourceMass) ? Number(sourceMass) : null;
  return `${length} · ${Number.isFinite(mass) && mass > 0 ? `${rounded(mass)} kg` : 'Weight unset'}`;
}

function bucketColor(val, cuts, cols) {
  if (val == null || !Number.isFinite(val)) return MISSING_COL;
  for (let i = 0; i < cuts.length; i++) if (val <= cuts[i]) return cols[i];
  return cols[cols.length - 1];
}

const positive = v => Number.isFinite(v) && v > 0;
const odFor = s => s.meta?.pipe?.od_mm ?? s.diameter;
const wallFor = s => s.meta?.pipe?.wall_mm ?? s.thickness;
const mm = n => String(Math.round(n * 1000) / 1000);

function wallAssessment(seg) {
  const m = seg?.meta ?? {};
  const od = odFor(seg), wt = wallFor(seg);
  const prefix = positive(wt) ? mm(wt) + 'mm · ' : '';
  const missing = readout => ({ color: MISSING_COL, readout, assigned: false });
  if (!positive(wt)) return missing('Unset Wall');
  if (String(seg.type ?? '').toUpperCase() !== 'PIPE' || m.arc || m.rigid) return missing(prefix+'Straight pipe only');
  if (!positive(od) || 2*wt >= od) return missing(prefix + 'Invalid/Unset OD');
  if (!Number.isFinite(m.internalMPa) || m.internalMPa < 0) return missing(prefix + 'Set internal pressure');
  if (!positive(m.allowableMPa)) return missing(prefix + 'Set allowable stress');
  const pd = straightPipePressureDesign({
    pressureMPa: m.internalMPa, odMm: od, nominalWallMm: wt, allowableMPa: m.allowableMPa,
    qualityFactor: m.qualityFactor, weldStrengthFactor: m.weldStrengthFactor,
    coefficientY: m.coefficientY, corrosionMm: m.corrosionMm, millTolerancePct: m.millTolerance, source:m.source,
  });
  if (!['PASSED','FAILED'].includes(pd.status) || !Number.isFinite(pd.utilization) || pd.warnings?.length) {
    const why = pd.missing?.length ? 'Set '+describeIsoPressureInputs(pd.missing) : 'Review pressure design basis';
    return missing(prefix + why);
  }
  const util=pd.utilization;
  return { color: bucketColor(util,[0.5,0.85,1],['#10b981','#f59e0b','#fb923c','#f43f5e']), readout: prefix + (util*100).toFixed(0)+'%', assigned:true };
}

export function resolveSegmentOverlayInfo(seg, doc, solveRes, mode = 'stress', categories = null, units = null) {
  const hasSpecs = seg.diameter > 0 && seg.thickness > 0;
  const m = seg.meta ?? {};
  const values=categories??isoOverlayCategories({...doc,segments:doc?.segments??[seg]},mode,units);
  if (values) {
    const value=values.bySegment.get(seg.id);
    return { color:value?.color??MISSING_COL, readout:value?.label??(mode==='material'?'Material unset':'Temperature unset'), assigned:Boolean(value) };
  }
  if (mode === 'pressure') {
    const p = m.internalMPa;
    const assigned = Boolean(hasValue(p));
    const col = assigned ? bucketColor(Number(p), [0.001, 1.5, 5], ['#38bdf8', '#10b981', '#f59e0b', '#f43f5e']) : MISSING_COL;
    return { color: col, readout: assigned ? `${rounded(pressureAs(Number(p), units))} ${pressureUnit(units)}` : 'Unset P', assigned };
  }
  if (mode === 'wall') return wallAssessment(seg);
  if (mode === 'disp') {
    const disp = solveRes?.nodeDisplacements;
    const u1 = disp?.[seg.startNodeId], u2 = disp?.[seg.endNodeId];
    const maxD = Math.max(0.01, solveRes?.maxDispMm ?? 0);
    if (!u1 || !u2) return { color: hasSpecs ? '#38bdf8' : MISSING_COL, readout: 'Unsolved', assigned: Boolean(hasSpecs) };
    const mag = Math.max(Math.hypot(...u1), Math.hypot(...u2));
    const r = mag / maxD;
    return { color: bucketColor(r, [0.25, 0.55, 0.85], ['#0ea5e9', '#10b981', '#f59e0b', '#f43f5e']), readout: `${mag.toFixed(1)}mm`, assigned: true };
  }
  // Default 'stress'
  const st = solveRes?.elementStresses?.[seg.id];
  if (!hasSpecs) return { color: 'var(--iso-warn, #f59e0b)', readout: 'Missing Spec', assigned: false };
  if (!st || (st.ratio == null && st.stressMPa == null)) return { color: 'var(--iso-pipe, #38bdf8)', readout: 'Unsolved', assigned: true };
  if (!Number.isFinite(st.ratio)) return { color: MISSING_COL, readout: 'No allowable / ratio', assigned: false };
  const r = st.ratio;
  return { color: bucketColor(r, [0.4, 0.75, 1.0], ['#0ea5e9', '#10b981', '#f59e0b', '#f43f5e']), readout: `${(r * 100).toFixed(0)}%`, assigned: true };
}

export function buildIsoOverlayLegend(doc, solveRes, mode = 'stress', scaleTag = '', units = null) {
  const segs = doc?.segments ?? [];
  const title=ISO_COLOR_MODES.find(([id])=>id===mode)?.[1] ?? 'Overlay';
  const categories=isoOverlayCategories(doc??{},mode,units);
  if(categories)return {title,items:categories.entries,missing:categories.missing,scaleTag};
  const missing = segs.filter((s) => !resolveSegmentOverlayInfo(s, doc, solveRes, mode).assigned).length;
  const spec = {
    stress: { title, items: [['#0ea5e9', '≤40%'], ['#10b981', '≤75%'], ['#f59e0b', '≤100%'], ['#f43f5e', '>100%']] },
    disp: { title: 'Disp / δmax', items: [['#0ea5e9', '25%'], ['#10b981', '55%'], ['#f59e0b', '85%'], ['#f43f5e', 'Peak']] },
    pressure: { title: `Press (${pressureUnit(units)})`, items: [['#38bdf8', '≈0'], ['#10b981', rounded(pressureAs(1.5, units))], ['#f59e0b', rounded(pressureAs(5, units))], ['#f43f5e', `>${rounded(pressureAs(5, units))}`]] },
    wall: { title: 'Code Wall %', items: [['#10b981', '≤50'], ['#f59e0b', '85'], ['#fb923c', '100'], ['#f43f5e', 'Fail']] },
  }[mode] ?? { title: 'Overlay', items: [] };

  const items = spec.items.map(([color,label])=>({color,label}));
  if (missing > 0) items.push({ color: MISSING_COL, label: `${missing} Unset` });
  return { title: spec.title, items, missing, scaleTag };
}
