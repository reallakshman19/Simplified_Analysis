import { BORE_TO_STD_SECTION } from './isoUxmlAttrHelper.js';
import { writeIsoDryMassAuthority } from './isoDryMassAuthority.js';
import { isoPieceRating } from './isoDesignations.js';

const rnd = (v, d = 4) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null);
const toC = (f) => (Number.isFinite(Number(f)) ? rnd(((Number(f) - 32) * 5) / 9) : null);
const toKPa = (m) => (Number.isFinite(Number(m)) ? rnd(Number(m) * 1000) : null);

export function inferBore(odMm) {
  if (!(odMm > 0)) return 200;
  let best = 200, diff = Infinity;
  for (const [b, [od]] of Object.entries(BORE_TO_STD_SECTION)) {
    const d = Math.abs(od - odMm);
    if (d < diff) { diff = d; best = Number(b); }
  }
  return diff < 6 ? best : Math.round(odMm * 0.9);
}

export function buildAttrs(seg, bore, lineRef) {
  const m = seg.meta ?? {};
  const od = Number(seg.diameter ?? m.od_mm ?? 0) || null;
  const wall = Number(seg.thickness ?? m.wall_mm ?? 0) || null;
  const assignedMaterial = ['user','catalogue'].includes(m.materialBasis);
  const mat = assignedMaterial ? seg.material : m.rawMaterial ?? seg.material;
  const raw = {
    SIZE: String(bore),
    ...(m.sectionUnavailable ? {'WALL-SPEC-UNAVAILABLE': true} : {}),
    ...(m.schedule ? { SCHEDULE: String(m.schedule) } : {}),
    ...(isoPieceRating(seg) ? { RATING: String(isoPieceRating(seg)) } : {}),
    ...(m.lineNo ? { 'PIPETOOLS-LINE-NO': m.lineNo } : {}),
    ...(mat ? {MATERIAL:mat} : {}),
    ...(m.materialNumber!=null?{'MATERIAL-NUMBER':String(m.materialNumber)}:{}),
    ...(m.materialCode!=null?{'PIPING-CODE':String(m.materialCode)}:{}),
    ...(assignedMaterial && mat ? { 'PIPETOOLS-MATERIAL-NAME':mat } : {}),
    ...(m.tOperate != null ? { 'TEMPERATURE-1': toC(m.tOperate) } : {}),
    ...(m.tInstall != null ? { 'INSTALLATION-TEMPERATURE': toC(m.tInstall) } : {}),
    ...(m.internalMPa != null ? { 'PRESSURE-1': toKPa(m.internalMPa) } : {}),
    ...(m.externalMPa != null ? { 'EXTERNAL-PRESSURE': toKPa(m.externalMPa) } : {}),
    ...(m.allowableMPa != null ? { 'ALLOWABLE-STRESS': toKPa(m.allowableMPa) } : {}),
    ...(m.source?{'PRESSURE-DESIGN-SOURCE':m.source}:{}),
    ...(m.axialBasis ? { 'PRESSURE-AXIAL-BASIS': String(m.axialBasis) } : {}),
    ...(m.corrosionMm != null ? { 'CORROSION-ALLOWANCE': m.corrosionMm } : {}),
    ...(m.millTolerance != null ? { 'MILL-TOLERANCE': m.millTolerance } : {}),
    ...(m.qualityFactor != null ? { 'QUALITY-FACTOR': m.qualityFactor } : {}),
    ...(m.weldStrengthFactor != null ? { 'WELD-STRENGTH-FACTOR': m.weldStrengthFactor } : {}),
    ...(m.coefficientY != null ? { 'COEFFICIENT-Y': m.coefficientY } : {}),
    ...(m.insulationMm != null ? { 'INSULATION-THICKNESS': m.insulationMm } : {}),
    ...(m.insulationDensityKgM3 != null ? { 'INSULATION-DENSITY-KG-M3': m.insulationDensityKgM3 } : {}),
    ...(m.fluidDensityKgM3 != null ? { 'FLUID-DENSITY-KG-M3': m.fluidDensityKgM3 } : {}),
    ...(m.densityKgM3 != null ? { 'MATERIAL-DENSITY-KG-M3': m.densityKgM3 } : {}),
    ...(m.massKgPerM != null ? { catalogueWeightKgPerM: m.massKgPerM } : {}),
    ...(m.catalogRowId ? { 'CATALOGUE-RECORD-ID': String(m.catalogRowId) } : {}),
    ...(seg.type==='REDUCER' && m.eccentricFlatSide ? { 'PIPETOOLS-ECCENTRIC-FLAT':m.eccentricFlatSide } : {}),
    // An unqualified source dimension weight is not an accepted installed mass.
    ...(Number.isFinite(m.massKg) ? { 'PIPETOOLS-COMPONENT-MASS-KG':m.massKg } : {}),
    ...writeIsoDryMassAuthority(m),
    ...(m.massSource==='manual' ? { 'PIPETOOLS-MANUAL-MASS':'true' } : {}),
    ...(Number.isFinite(m.faceToFaceMm) ? { 'PIPETOOLS-INSTALLED-LENGTH-MM':m.faceToFaceMm } : {}),
    ...(m.installedLengthSource==='manual' ? { 'PIPETOOLS-MANUAL-LENGTH':'true' } : {}),
    ...(m.sectionBasis ? { 'PIPETOOLS-SECTION-BASIS': m.sectionBasis } : {}),
    ...(m.materialBasis ? { 'PIPETOOLS-MATERIAL-BASIS': m.materialBasis } : {}),
    ...(seg.type==='PIPE' && m.materialBasis==='user' && m.materialInheritedFromId ? { 'PIPETOOLS-MATERIAL-INHERITED-FROM': String(m.materialInheritedFromId) } : {}),
    ...(m.allowableBasis ? { 'PIPETOOLS-ALLOWABLE-BASIS': m.allowableBasis } : {}),
    ...(m.service ? { SERVICE: String(m.service) } : {}),
    ...(m.rigid === true ? { RIGID: true } : {}),
    ...(seg.type==='RIGID' && m.customRigidName ? { 'PIPETOOLS-CUSTOM-RIGID-NAME':m.customRigidName } : {}),
    'PIPELINE-REFERENCE': lineRef,
    SOURCE: 'pipetools-iso3d',
  };
  return {
    raw,
    norm: { type: seg.type, subtype: String(m.subtype ?? ''), nps: String(bore), dn: '', schedule: String(m.schedule ?? ''), classRating: String(isoPieceRating(seg)), facing: '', endType: '', supportKind: '' },
    derived: {
      bore, outletBore: m.outletOdMm ? inferBore(m.outletOdMm) : null, branchBore: null, sourceAnchorRolesExplicit: true,
      engineeringGeometry: { ...(od ? { odMm: od } : {}), ...(wall ? { wallThicknessMm: wall } : {}), ...(m.outletOdMm ? { reducerSmallOdMm: m.outletOdMm } : {}), ...(m.outletWallMm ? { reducerSmallWallThicknessMm: m.outletWallMm } : {}) },
      engineeringAttributes: { ...raw },
      dimensions: { ...(od ? { odMm: od } : {}), ...(wall ? { wallMm: wall, wallThicknessMm: wall } : {}), ...(od && wall ? { boreMm: rnd(od - 2 * wall, 2) } : {}), ...(m.densityKgM3 ? { materialDensityKgM3: m.densityKgM3 } : {}), ...(Number.isFinite(m.weightKg)?{weightKg:m.weightKg}:{}) },
    },
  };
}
