/** Long-press process properties validator & facade re-exporting support assignment helpers. */

import { propagateSegmentProperties } from './isoPropertyPropagation.js';
export { SUPPORT_PRESET_TYPES, resolveNodeDominantAxis, applyNodeSupport } from './isoSupportModel.js';

export const PRESSURE_AXIAL_BASIS_OPTIONS = Object.freeze([
  'MEMBRANE_ONLY',
  'CLOSED_END_EXTENSION',
  'AXIAL_INCLUDED_IN_FRAME',
  'OPEN_END',
  'UNSPECIFIED',
]);

const numOrBlank = (v) => {
  if (v === '' || v === null || v === undefined || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
};

export const tempToDegF = (val, unit = 'F') => (val == null ? null : unit === 'C' ? (val * 9) / 5 + 32 : val);
export const pressureToMPa = (val, unit = 'MPa') => {
  if (val == null) return null;
  if (unit === 'bar') return val * 0.1;
  if (unit === 'psi') return val * 0.006894757293168361;
  return val;
};

import { ISO_CASE_ALLOWABLE_FIELDS } from './isoCaseAllowables.js';

/** Validate and apply Long-Press Process Properties onto segmentId (+ optional downstream cascade). */
export function applySegmentProcessProperties(
  doc,
  segmentId,
  rawInput = {},
  { cascade = true, units = { temp: 'F', pressure: 'MPa' } } = {},
) {
  const seg = doc.segments.find((s) => s.id === segmentId);
  if (!seg) return { ok: false, error: `Unknown segment ${segmentId}.` };

  const fields = {
    tOperate: numOrBlank(rawInput.tOperate),
    tInstall: numOrBlank(rawInput.tInstall),
    internalMPa: numOrBlank(rawInput.internalMPa),
    externalMPa: numOrBlank(rawInput.externalMPa),
    fluidDensityKgM3: numOrBlank(rawInput.fluidDensityKgM3),
    insulationMm: numOrBlank(rawInput.insulationMm),
    insulationDensityKgM3: numOrBlank(rawInput.insulationDensityKgM3),
    corrosionMm: numOrBlank(rawInput.corrosionMm),
    millTolerance: numOrBlank(rawInput.millTolerance),
    densityKgM3: numOrBlank(rawInput.densityKgM3),
    allowableMPa: numOrBlank(rawInput.allowableMPa),
    qualityFactor: numOrBlank(rawInput.qualityFactor),
    weldStrengthFactor: numOrBlank(rawInput.weldStrengthFactor),
    coefficientY: numOrBlank(rawInput.coefficientY),
    ...Object.fromEntries(ISO_CASE_ALLOWABLE_FIELDS.map(key=>[key,numOrBlank(rawInput[key])])),
  };

  for (const [k, v] of Object.entries(fields)) {
    if (Number.isNaN(v)) return { ok: false, error: `Invalid numeric entry for ${k}.` };
  }
  const internalMPa = pressureToMPa(fields.internalMPa, units.pressure);
  const externalMPa = pressureToMPa(fields.externalMPa, units.pressure);
  if (internalMPa != null && internalMPa < 0) return { ok: false, error: 'Internal pressure cannot be negative.' };
  if (externalMPa != null && externalMPa < 0) return { ok: false, error: 'External pressure cannot be negative.' };
  if (fields.fluidDensityKgM3 != null && fields.fluidDensityKgM3 < 0) return { ok: false, error: 'Fluid density cannot be negative.' };
  if (fields.insulationMm != null && fields.insulationMm < 0) return { ok: false, error: 'Insulation thickness cannot be negative.' };
  if (fields.insulationDensityKgM3 != null && fields.insulationDensityKgM3 < 0) return { ok: false, error: 'Insulation density cannot be negative.' };
  if (fields.corrosionMm != null && fields.corrosionMm < 0) return { ok: false, error: 'Corrosion allowance cannot be negative.' };
  if (fields.millTolerance != null && (fields.millTolerance < 0 || fields.millTolerance >= 100)) {
    return { ok: false, error: 'Mill tolerance (%) must satisfy 0 <= value < 100.' };
  }
  if (fields.densityKgM3 != null && fields.densityKgM3 <= 0) return { ok: false, error: 'Steel density must be > 0 kg/m³.' };
  if (fields.allowableMPa != null && fields.allowableMPa <= 0) return { ok: false, error: 'Allowable stress must be > 0 MPa.' };
  if (ISO_CASE_ALLOWABLE_FIELDS.some(key=>fields[key]!=null && !(fields[key]>0))) return {ok:false,error:'Sc and Sh must be positive MPa values.'};
  for (const [k, label] of [['qualityFactor', 'Quality Ej'], ['weldStrengthFactor', 'Weld factor W'], ['coefficientY', 'Coeff Y']]) {
    if (fields[k] != null && (fields[k] <= 0 || fields[k] > 1)) return { ok: false, error: `${label} must satisfy 0 < value <= 1.` };
  }

  const corrosion = Object.hasOwn(rawInput,'corrosionMm') ? fields.corrosionMm : seg.meta?.corrosionMm;
  const tolerance = Object.hasOwn(rawInput,'millTolerance') ? fields.millTolerance : seg.meta?.millTolerance;
  const effWall = seg.thickness != null ? seg.thickness * (1 - (tolerance ?? 0) / 100) - (corrosion ?? 0) : null;
  if (effWall !== null && effWall <= 0) {
    return { ok: false, error: `Effective wall (${effWall.toFixed(2)} mm) <= 0 after corrosion/mill allowance.` };
  }

  const axialBasis = rawInput.axialBasis && PRESSURE_AXIAL_BASIS_OPTIONS.includes(rawInput.axialBasis)
    ? rawInput.axialBasis
    : rawInput.axialBasis === null ? null : undefined;
  const processPatch = {
    ...Object.fromEntries(ISO_CASE_ALLOWABLE_FIELDS.filter(key=>Object.hasOwn(rawInput,key)).map(key=>[key,fields[key]])),
    ...(Object.hasOwn(rawInput,'caseAllowableSource')?{caseAllowableSource:String(rawInput.caseAllowableSource??'').trim()||null}:{}),
    ...(Object.hasOwn(rawInput,'scMaterialId')?{scMaterialId:String(rawInput.scMaterialId??'').trim()||null,scMaterialBasis:rawInput.material||seg.material||null}:{}),
    ...(Object.hasOwn(rawInput, 'tOperate') ? { tOperate: tempToDegF(fields.tOperate, units.temp) } : {}),
    ...(Object.hasOwn(rawInput, 'tInstall') ? { tInstall: tempToDegF(fields.tInstall, units.temp) } : {}),
    ...(Object.hasOwn(rawInput, 'internalMPa') ? { internalMPa } : {}),
    ...(Object.hasOwn(rawInput, 'externalMPa') ? { externalMPa } : {}),
    ...(axialBasis !== undefined ? { axialBasis } : {}),
    ...(Object.hasOwn(rawInput, 'fluidDensityKgM3') ? { fluidDensityKgM3: fields.fluidDensityKgM3 } : {}),
    ...(Object.hasOwn(rawInput, 'insulationMm') ? { insulationMm: fields.insulationMm } : {}),
    ...(Object.hasOwn(rawInput, 'insulationDensityKgM3') ? { insulationDensityKgM3: fields.insulationDensityKgM3 } : {}),
    ...(Object.hasOwn(rawInput, 'corrosionMm') ? { corrosionMm: fields.corrosionMm } : {}),
    ...(Object.hasOwn(rawInput, 'millTolerance') ? { millTolerance: fields.millTolerance } : {}),
    ...(Object.hasOwn(rawInput, 'densityKgM3') ? { densityKgM3: fields.densityKgM3 } : {}),
    ...(Object.hasOwn(rawInput, 'allowableMPa') ? { allowableMPa: fields.allowableMPa } : {}),
    ...(Object.hasOwn(rawInput, 'qualityFactor') ? { qualityFactor: fields.qualityFactor } : {}),
    ...(Object.hasOwn(rawInput, 'weldStrengthFactor') ? { weldStrengthFactor: fields.weldStrengthFactor } : {}),
    ...(Object.hasOwn(rawInput,'service') ? { service:String(rawInput.service ?? '').trim() || null } : {}),
    ...(Object.hasOwn(rawInput,'source')?{source:String(rawInput.source??'').trim()||null}:{}),
    ...(Object.hasOwn(rawInput, 'coefficientY') ? { coefficientY: fields.coefficientY } : {}),
    ...(Object.hasOwn(rawInput,'material') ? { material: String(rawInput.material??'').trim()||null } : {}),
  };

  const prop = propagateSegmentProperties(doc, segmentId, { processPatch, cascade });
  return { ok: true, ...prop };
}
