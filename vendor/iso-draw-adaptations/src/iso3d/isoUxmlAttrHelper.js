/** Pure attribute, unit & dimension extraction helpers for external piping-adapter/v1 UXML files. */

import { readIsoDryMassAuthority } from './isoDryMassAuthority.js';
import { splitSegmentAtFraction } from './isoRouteModel.js';

export const BORE_TO_STD_SECTION = Object.freeze({
  15: [21.34, 2.77, '40S'], 20: [26.67, 2.87, '40S'], 25: [33.4, 3.38, '40'],
  32: [42.16, 3.56, '40'], 40: [48.26, 3.68, '40'], 50: [60.33, 3.91, 'STD'],
  65: [73.03, 5.16, '40'], 80: [88.9, 5.49, '40'], 100: [114.3, 6.02, '40'],
  150: [168.28, 7.11, '40'], 200: [219.08, 8.18, '40'], 250: [273.05, 9.27, '40'],
  300: [323.85, 9.53, 'STD'], 350: [355.6, 9.53, '30'], 400: [406.4, 9.53, '30'],
});

const numOrNull = (v) => {
  if (v === '' || v === null || v === undefined || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export function toDegF(val, unit = 'F') {
  const n = numOrNull(val);
  if (n == null) return null;
  return String(unit).toUpperCase().startsWith('C') ? Math.round(((n * 9) / 5 + 32) * 100) / 100 : n;
}

export function toMPa(val, unit = 'MPa') {
  const n = numOrNull(val);
  if (n == null) return null;
  const u = String(unit || 'MPa').toLowerCase();
  if (u === 'kpa') return n * 0.001;
  if (u === 'bar') return n * 0.1;
  if (u === 'psi') return n * 0.006894757293168361;
  if (u === 'pa') return n * 1e-6;
  return n;
}

export function normalizeExternalMat(raw) {
  return String(raw ?? '').trim() || null;
}

export function externalFittingMaterial(comp) {
  const { material,meta:{rawMaterial,materialBasis,materialNumber,materialCode} }=extractExternalProcessMeta(comp);
  return material || materialBasis==='user' ? {material,meta:{rawMaterial,materialBasis,materialNumber,materialCode}} : null;
}

export function mapUxmlSegmentType(segType, compType) {
  const t = String(compType || segType || 'PIPE').toUpperCase();
  if (t==='RIGID') return 'RIGID';
  if (t.includes('TEE')) return 'TEE';
  if (t.includes('REDUCER')) return 'REDUCER';
  if (t.includes('VALVE')) return 'VALVE';
  if (t.includes('FLANGE')) return 'FLANGE';
  if (t.includes('GASKET')) return 'GASKET';
  if (t.includes('OLET')) return 'OLET';
  if (t.includes('ELBOW') || t.includes('BEND')) return 'ELBOW';
  return 'PIPE';
}

export function resolveComponentOdWall(comp = {}, boreOverride = null) {
  const dims = comp.derived?.dimensions ?? {};
  const eng = comp.derived?.engineeringGeometry ?? {};
  const raw = comp.rawAttributes ?? {};
  const bore = numOrNull(boreOverride ?? comp.bore ?? comp.derived?.bore ?? raw.SIZE);
  const std = bore != null ? BORE_TO_STD_SECTION[Math.round(bore)] : null;
  const sourceOd = numOrNull(comp.diameter ?? dims.odMm ?? eng.odMm ?? eng.flangeHubEndOdMm ?? eng.oletOdMm);
  const sourceWall = numOrNull(comp.thickness ?? dims.wallMm ?? dims.wallThicknessMm ?? eng.wallThicknessMm);
  const od = sourceOd ?? std?.[0] ?? null;
  const wall = sourceWall ?? (raw['WALL-SPEC-UNAVAILABLE']===true?null:std?.[1]??null);
  const sch = String(comp.normalized?.schedule || raw.SCHEDULE || std?.[2] || '').trim() || null;
  return { od, wall, sch, weightKg: numOrNull(dims.weightKg), sectionBasis:
    raw['PIPETOOLS-SECTION-BASIS'] ?? ((od != null && sourceOd == null) || (wall != null && sourceWall == null) ? 'preliminary' : 'uxml') };
}

export function extractExternalProcessMeta(comp = {}, units = {}) {
  const raw = { ...(comp.derived?.engineeringAttributes ?? {}), ...(comp.rawAttributes ?? {}) };
  const tUnit = units.temperature || 'F';
  const pUnit = units.pressure || 'MPa';
  const tOperate = toDegF(raw['TEMPERATURE-1'] ?? raw.tOperate, tUnit);
  const tInstall = toDegF(raw['INSTALLATION-TEMPERATURE'] ?? raw.tInstall, tUnit);
  const internalMPa = toMPa(raw['PRESSURE-1'] ?? raw.internalMPa, pUnit);
  const corrosionMm = numOrNull(raw['CORROSION-ALLOWANCE'] ?? raw.corrosionMm);
  const insulationMm = numOrNull(raw['INSULATION-THICKNESS'] ?? raw.insulationMm);
  const insulationDensityKgM3 = numOrNull(raw['INSULATION-DENSITY-KG-M3'] ?? raw.insulationDensityKgM3);
  const fluidDensityKgM3 = numOrNull(raw['FLUID-DENSITY-KG-M3'] ?? raw.fluidDensityKgM3);
  const densityKgM3 = numOrNull(raw['MATERIAL-DENSITY-KG-M3'] ?? raw.densityKgM3);
  const massKgPerM = numOrNull(raw.catalogueWeightKgPerM ?? raw.massKgPerM);
  const allowRaw = numOrNull(raw['ALLOWABLE-STRESS'] ?? raw.allowableMPa);
  const allowableMPa = allowRaw != null ? toMPa(allowRaw, pUnit) : null;
  const externalMPa = toMPa(raw['EXTERNAL-PRESSURE'] ?? raw.externalMPa, pUnit);
  const millTolerance = numOrNull(raw['MILL-TOLERANCE'] ?? raw.millTolerance);
  const qualityFactor = numOrNull(raw['QUALITY-FACTOR'] ?? raw.qualityFactor);
  const weldStrengthFactor = numOrNull(raw['WELD-STRENGTH-FACTOR'] ?? raw.weldStrengthFactor);
  const coefficientY = numOrNull(raw['COEFFICIENT-Y'] ?? raw.coefficientY);
  const axialBasis = raw['PRESSURE-AXIAL-BASIS'] ?? raw.axialBasis ?? null;
  const rawMat = String(raw['MATERIAL-NAME'] ?? raw.MATERIAL ?? raw.materialName ?? comp.materialName ?? comp.material ?? '').trim() || null;
  const materialNumber=raw['MATERIAL-NUMBER']??raw['MATERIAL-NO']??raw['MAT-NO']??raw.materialNumber??comp.materialNumber;
  const materialCode=raw['PIPING-CODE']??raw['MATERIAL-CODE']??raw['APPLICABLE-PIPING-CODE']??raw.materialCode??comp.materialCode;
  const material = raw['PIPETOOLS-MATERIAL-NAME'] ?? normalizeExternalMat(rawMat??materialNumber);
  const norm = comp.normalized ?? {};
  const eng = comp.derived?.engineeringGeometry ?? {};
  const installedMass = numOrNull(raw['PIPETOOLS-COMPONENT-MASS-KG']);
  const installedLength = numOrNull(raw['PIPETOOLS-INSTALLED-LENGTH-MM']);
  return {
    material,
    meta: {
      ...(raw['PIPETOOLS-SECTION-BASIS'] ? { sectionBasis: raw['PIPETOOLS-SECTION-BASIS'] } : {}),
      ...(raw['PIPETOOLS-MATERIAL-BASIS'] ? { materialBasis: raw['PIPETOOLS-MATERIAL-BASIS'] } : {}),
      ...(raw['PIPETOOLS-MATERIAL-BASIS']==='user' && typeof raw['PIPETOOLS-MATERIAL-INHERITED-FROM']==='string' && raw['PIPETOOLS-MATERIAL-INHERITED-FROM'].trim() ? {materialInheritedFromId:raw['PIPETOOLS-MATERIAL-INHERITED-FROM']} : {}),
      ...(raw['PIPETOOLS-ALLOWABLE-BASIS'] ? { allowableBasis: raw['PIPETOOLS-ALLOWABLE-BASIS'] } : {}),
      ...(tOperate != null ? { tOperate } : {}),
      ...(tInstall != null ? { tInstall } : {}),
      ...(internalMPa != null ? { internalMPa } : {}),
      ...(externalMPa != null ? { externalMPa } : {}),
      ...(allowableMPa != null ? { allowableMPa } : {}),
      ...(typeof raw['PRESSURE-DESIGN-SOURCE']==='string'?{source:raw['PRESSURE-DESIGN-SOURCE']}:{}),
      ...(axialBasis ? { axialBasis } : {}),
      ...(raw.SERVICE ? { service:String(raw.SERVICE) } : {}),
      ...(millTolerance != null ? { millTolerance } : {}),
      ...(qualityFactor != null ? { qualityFactor } : {}),
      ...(weldStrengthFactor != null ? { weldStrengthFactor } : {}),
      ...(coefficientY != null ? { coefficientY } : {}),
      ...(corrosionMm != null ? { corrosionMm } : {}),
      ...(insulationMm != null ? { insulationMm } : {}),
      ...(insulationDensityKgM3 != null ? { insulationDensityKgM3 } : {}),
      ...(fluidDensityKgM3 != null ? { fluidDensityKgM3 } : {}),
      ...(densityKgM3 != null ? { densityKgM3 } : {}),
      ...(massKgPerM != null ? { massKgPerM } : {}),
      ...(raw.RIGID === true ? { rigid: true } : {}),
      ...(raw['WALL-SPEC-UNAVAILABLE']===true?{sectionUnavailable:true}:{}),
      ...(rawMat ? { rawMaterial: rawMat } : {}),
      ...(materialNumber!=null&&String(materialNumber).trim()?{materialNumber:String(materialNumber).trim()}:{}),
      ...(materialCode!=null&&String(materialCode).trim()?{materialCode:String(materialCode).trim()}:{}),
      ...(norm.subtype ? { subtype: norm.subtype } : {}),
      ...(['top','bottom'].includes(raw['PIPETOOLS-ECCENTRIC-FLAT']) ? { eccentricFlatSide:raw['PIPETOOLS-ECCENTRIC-FLAT'] } : {}),
      ...(installedMass!=null && installedMass>=0 ? { massKg:installedMass } : {}),
      ...(typeof raw['PIPETOOLS-CUSTOM-RIGID-NAME']==='string' ? { customRigidName:raw['PIPETOOLS-CUSTOM-RIGID-NAME'] } : {}),
      ...(String(raw['PIPETOOLS-MANUAL-MASS'])==='true' ? { massSource:'manual',massBasis:'manual installed weight' } : {}),
      ...readIsoDryMassAuthority(raw),
      ...(installedLength > 0 ? { faceToFaceMm:installedLength } : {}),
      ...(String(raw['PIPETOOLS-MANUAL-LENGTH'])==='true' ? { installedLengthSource:'manual' } : {}),
      ...(norm.classRating || raw.RATING ? { rating: String(norm.classRating || raw.RATING) } : {}),
      ...(typeof raw['PIPETOOLS-LINE-NO']==='string' ? { lineNo:raw['PIPETOOLS-LINE-NO'] } : {}),
      ...(raw['CATALOGUE-RECORD-ID'] ? { catalogRowId: raw['CATALOGUE-RECORD-ID'] } : {}),
      ...(comp.derived?.dimensions?.weightKg != null ? { weightKg: comp.derived.dimensions.weightKg } : {}),
      ...(eng.flangeOdMm != null ? { flangeOdMm: eng.flangeOdMm } : {}),
      ...(eng.reducerSmallOdMm != null ? { outletOdMm: eng.reducerSmallOdMm } : {}),
      ...(eng.reducerSmallWallThicknessMm != null ? { outletWallMm: eng.reducerSmallWallThicknessMm } : {}),
    },
  };
}

const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = (a) => scale3(a, 1 / (Math.hypot(...a) || 1));

export function computeElbowArcMeta(ep1Pt, cpPt, ep2Pt, c2e) {
  const uIn = norm3(sub3(cpPt, ep1Pt)), uOut = norm3(sub3(ep2Pt, cpPt));
  const theta = Math.acos(Math.max(-1, Math.min(1, uIn[0] * uOut[0] + uIn[1] * uOut[1] + uIn[2] * uOut[2])));
  const crossV = cross3(uIn, uOut), cn = Math.hypot(...crossV);
  if (cn <= 1e-6 || theta <= 0.08) return {};
  const normal = scale3(crossV, 1 / cn);
  const R = c2e / Math.tan(theta / 2);
  const centerMm = add3(ep1Pt, scale3(cross3(normal, uIn), R));
  return { bendRadiusMm: R, bendFactorMethod: 'B31J2017_UNFLANGED_90', arc: { centerMm, normal, sweepRad: theta } };
}

export function splitClosestSegmentAtPoint(doc, pt, tolMm = 2.5, accept = () => true) {
  const nMap = new Map(doc.nodes.map((n) => [n.id, n]));
  let best = null;
  for (const s of doc.segments) {
    if (!accept(s)) continue;
    const a = nMap.get(s.startNodeId), b = nMap.get(s.endNodeId);
    if (!a || !b) continue;
    const vx = b.x - a.x, vy = b.y - a.y, vz = b.z - a.z, L2 = vx * vx + vy * vy + vz * vz;
    if (L2 <= 1e-6) continue;
    const t = ((pt[0] - a.x) * vx + (pt[1] - a.y) * vy + (pt[2] - a.z) * vz) / L2;
    const orthoDist = Math.hypot(pt[0] - (a.x + vx * t), pt[1] - (a.y + vy * t), pt[2] - (a.z + vz * t));
    if (orthoDist <= tolMm && t > 0.002 && t < 0.998 && (!best || orthoDist < best.orthoDist)) {
      best = { segId: s.id, t, orthoDist };
    }
  }
  if (!best) return null;
  const res = splitSegmentAtFraction(doc, best.segId, best.t);
  res.doc.nodes = res.doc.nodes.map((n) => (n.id === res.splitNodeId ? { ...n, x: pt[0], y: pt[1], z: pt[2] } : n));
  return { doc: res.doc, nodeId: res.splitNodeId };
}

export function mapSupportPreset(sup) {
  const k = String(sup?.supportKind ?? sup?.restraint?.kind ?? '').toUpperCase();
  if (k === 'ANCHOR') return 'ANCHOR';
  if (k === 'FRICTION_SHOE' || k === 'FRICTION') return 'FRICTION_SHOE';
  if (k === 'REST' || k === 'VERTICAL' || k === 'SHOE') return 'VERTICAL';
  if (k.includes('GUIDE')) return 'GUIDE';
  if (k.includes('STOP')) return 'STOP';
  if (k === 'SPRING') return 'SPRING';
  return k === 'PIN' ? 'PIN' : null;
}
