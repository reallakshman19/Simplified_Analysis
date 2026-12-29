import weightRows from '../../vendors/loadcalc-master-data/wtValveweights.json' with { type: 'json' };
import bolts from '../../core/pcd/pcdFlangeBolts.json' with { type: 'json' };
import valves from '../../core/pcd/pcdValveWeights.json' with { type: 'json' };
import { npsToDn, resolvePipeDimensions } from '../../core/geometry/pipeSchedules.js';
import { dnFromOd } from '../../core/pcd/pipeCatalog.js';
import { PCD_FLANGE_WEIGHT_ROWS } from '../../core/pcd/pcdFlangeWeightRows.js';

// Visible defaults for support-load weights. Only a missing (null) value is
// filled; anything the user entered is kept. Every filled value is listed with
// its source so the user can see it and change it.
export const DEFAULT_WEIGHT_SETTINGS = Object.freeze({
  enabled: true,
  fluidDensity_kg_m3: 1000,
  ratingClass: 150,
  valveType: 'Flanged Gate Valve',
  flangeType: 'Weldneck Flange',
  addBoltWeights: false,
});

const MATERIAL_DENSITIES = [
  { pattern: /825|INCOLOY|SB-?42[34]/iu, value: 8140, label: 'Alloy 825' },
  { pattern: /STAINLESS|AUSTENITIC|\bSS|30[46]|31[06]|321|347|A312|F30[46]|F31[06]/iu, value: 8000, label: 'stainless steel' },
  { pattern: /CARBON|\bCS|LTCS|A106|A53|API ?5L|A333|A105|A234|A350|A671|A672/iu, value: 7850, label: 'carbon steel' },
];
const FITTING_TYPES = new Set(['ELBOW', 'BEND', 'TEE', 'OLET', 'REDUCER', 'REDUCER-CONCENTRIC', 'REDUCER-ECCENTRIC', 'CAP', 'CROSS']);
const typesWhere = (test) => [...new Set(weightRows.map((r) => r.TypeDesc).filter((t) => t && test(t)))].sort();
export const VALVE_WEIGHT_TYPES = Object.freeze(typesWhere((t) => /valve|instrument/iu.test(t)));
export const FLANGE_WEIGHT_TYPES = Object.freeze(typesWhere((t) => /\bflange\b|blind/iu.test(t)));

export function materialDensity(material) {
  const text = String(material ?? '');
  return MATERIAL_DENSITIES.find((m) => m.pattern.test(text)) ?? null;
}

/** DN of a segment from its DN, NPS or outside diameter (pipe catalog). */
export function segmentDn(segment) {
  const dn = Number(segment.pipe?.dn_mm);
  if (dn > 0) return dn;
  const fromNps = npsToDn(Number(segment.pipe?.nps));
  if (fromNps) return fromNps;
  const od = Number(segment.pipe?.od_mm);
  return od > 0 ? dnFromOd(od) : null;
}

export const LOADCALC_WEIGHTS = 'LOADCALC component-weight master';
export const PCD_FLANGE_WEIGHTS = 'PCD flange catalog (bare flange, no bolts)';
const PCD_FLANGE_SUBTYPE = { 'Weldneck Flange': 'WN', 'Blind Flange': 'BLIND' };
const pcdFlangeWeights = new Map(PCD_FLANGE_WEIGHT_ROWS.map(([subtype, dn, rating, kg]) => [`${subtype}|${dn}|${rating}`, kg]));

export const PCD_VALVE_WEIGHTS = 'PCD valve catalog';
export const PCD_LOADCALC_VALVE_WEIGHTS = 'PCD valve catalog (weight from LOADCALC)';
const PCD_VALVE_TYPE = {
  'Flanged Gate Valve': 'GATE', 'Flanged Globe Valve': 'GLOBE', 'Flanged Swing check Valve': 'SWING_CHECK', 'Flanged Control Valve': 'CONTROL',
  'Flanged wafer Valve': 'WAFER_CHECK', 'Wafer type Valve': 'BUTTERFLY_WAFER', 'Lug type Valve': 'BUTTERFLY_LUG',
  'Flanged Ball Valve -Full Bore': 'BALL_FULL_BORE', 'Flanged Ball Valve-Reduced Bore': 'BALL_REDUCED_BORE', 'Flanged Ball Valve -Short Pattern': 'BALL_SHORT_PATTERN',
  'Triple Offset Flanged Butterfly valve': 'BUTTERFLY_TRIPLE_OFFSET', 'Instrument-ESDV/UZV': 'ESDV', 'Instrument-XCV': 'XCV',
};
const pcdValveWeights = new Map(valves.rows.map(([type, dn, rating, kg, origin]) => [`${type}|${dn}|${rating}`, { kg, source: origin ? PCD_LOADCALC_VALVE_WEIGHTS : PCD_VALVE_WEIGHTS }]));
// LOADCALC lists the NPS 22 class 150 globe valve as 228 kg flanged but 1,600 kg with butt-weld ends; such a weight is not used.
const usable = (row) => !(row['BW KG'] > row['RF/RTJ KG']);

/**
 * Catalog weight for a type, DN and rating class (flanged ends). Weld-neck and blind flanges (the
 * bare B16.5 flange) and valves come from PCD. What PCD lacks comes from the LOADCALC master: the
 * NPS 22 swing check in class 900 and 1500, series A and B flanges, spectacle blinds, and blinds
 * above NPS 24.
 */
export function lookupComponentWeight(typeDesc, dn, ratingClass) {
  const row = weightRows.find((r) => r.TypeDesc === typeDesc && r.DN === dn && r.Rating === Number(ratingClass) && r['RF/RTJ KG'] > 0);
  const flange = pcdFlangeWeights.get(`${PCD_FLANGE_SUBTYPE[typeDesc]}|${dn}|${Number(ratingClass)}`);
  const valve = pcdValveWeights.get(`${PCD_VALVE_TYPE[typeDesc]}|${dn}|${Number(ratingClass)}`);
  if (!flange && !valve && !(row && usable(row))) return null;
  return { weight_kg: flange ?? valve?.kg ?? row['RF/RTJ KG'], source: flange ? PCD_FLANGE_WEIGHTS : valve?.source ?? LOADCALC_WEIGHTS, faceToFace_mm: row?.['RF-F/F'] || null, row: row ?? null };
}

const boltSets = new Map(bolts.rows.map(([dn, rating, count, size, rf, rtj]) => [`${dn}|${rating}`, { count, size, rf, rtj }]));
/** The bolts and nuts of one flanged joint, from PCD's flange tables; null when it lists none. */
export function lookupBoltSet(dn, ratingClass, face) {
  const set = boltSets.get(`${dn}|${Number(ratingClass)}`);
  if (!set) return null;
  const rtj = /RTJ|RING/i.test(face || '') && set.rtj > 0;
  return { weight_kg: rtj ? set.rtj : set.rf, count: set.count, size: set.size, face: rtj ? 'RTJ' : 'RF' };
}

const typeOf = (seg) => String(seg.type || 'PIPE').toUpperCase();
/** Flanges bolted to another flange, directly or through a gasket: each carries half of the joint's bolts. */
function pairedFlanges(segments) {
  const at = new Map(), ends = (seg) => [seg.startNode, seg.endNode];
  for (const seg of segments) if (['FLANGE', 'GASKET'].includes(typeOf(seg))) for (const n of ends(seg)) at.set(n, [...(at.get(n) ?? []), seg]);
  const meets = (seg, node, from) => (at.get(node) ?? []).some((other) => other !== seg && other !== from
    && (typeOf(other) === 'FLANGE' || (!from && ends(other).some((n) => n !== node && meets(other, n, seg)))));
  return new Set(segments.filter((seg) => typeOf(seg) === 'FLANGE' && ends(seg).some((n) => meets(seg, n, null))).map((seg) => seg.id));
}

/** Through-body catalog dimensions and dry mass for inline placement. */
export function inlineCatalogRows(dn, face) {
  const seen = new Set();
  const lengthKey = face === 'RTJ' ? 'RTJ F/F' : 'RF-F/F';
  return weightRows.flatMap(row => {
    if (row.DN !== dn || !(row.Rating > 0 && row[lengthKey] > 0 && row['RF/RTJ KG'] > 0)) return [];
    const type = /\bvalve\b/i.test(row.TypeDesc) ? 'VALVE' : /^Weldneck Flange/i.test(row.TypeDesc) ? 'FLANGE' : null;
    if (!type) return [];
    const id = `${row.Type}-${row.DN}-${row.Rating}-${face}`, hit = lookupComponentWeight(row.TypeDesc, dn, row.Rating);
    if (!hit || seen.has(id)) return [];
    seen.add(id);
    return [{ id, type, face, name: row.TypeDesc, rating: row.Rating, length_mm: row[lengthKey], weight_kg: hit.weight_kg, source: hit.source }];
  });
}

function fill(target, key, value, record) {
  if (target[key] !== null && target[key] !== undefined) return false;
  target[key] = value;
  record();
  return true;
}

/**
 * Model copy with missing weight inputs filled, plus the list of what was filled.
 * Valve and flange catalog weights are whole-body weights, so that
 * segment's pipe metal is not added again (component.weightIncludesBody).
 */
export function applyWeightDefaults(model = {}, settings = DEFAULT_WEIGHT_SETTINGS) {
  const s = { ...DEFAULT_WEIGHT_SETTINGS, ...settings };
  const defaultsUsed = [], diagnostics = [];
  const paired = s.addBoltWeights ? pairedFlanges(model.segments || []) : null;
  const segments = (model.segments || []).map((input) => {
    const seg = structuredClone(input);
    seg.pipe ??= {}; seg.contents ??= {}; seg.insulation ??= {}; seg.component ??= {};
    // A selected exact original source case must not prefill a different catalogue body or bolts.
    // The source binder alone checks and allocates the original explicit body; HOLD stays HOLD.
    const sourceBody=s.respectPtsSourceBodies===true&&seg.sourceProcess?.sourceWriter==='PIPETOOLS_ISO3D'&&Boolean(seg.sourceProcess?.ptsRigid);
    if(sourceBody)return seg;
    const note = (field, value, unit, source) => defaultsUsed.push({ segmentId: seg.id, field, value, unit, source });
    const dn = segmentDn(seg);
    if ((seg.pipe.od_mm == null || seg.pipe.wall_mm == null) && dn && seg.pipe.schedule) {
      const dims = resolvePipeDimensions(dn, seg.pipe.schedule);
      if (dims.od && dims.wt) {
        fill(seg.pipe, 'od_mm', dims.od, () => note('Outside diameter', dims.od, 'mm', `PCD pipe catalog, DN ${dn} schedule ${seg.pipe.schedule}`));
        fill(seg.pipe, 'wall_mm', dims.wt, () => note('Wall thickness', dims.wt, 'mm', `PCD pipe catalog, DN ${dn} schedule ${seg.pipe.schedule}`));
      }
    }
    const density = materialDensity(seg.pipe.material);
    if (density) fill(seg.pipe, 'materialDensity_kg_m3', density.value, () => note('Material density', density.value, 'kg/m³', `typical ${density.label} (${seg.pipe.material})`));
    else if (seg.pipe.materialDensity_kg_m3 == null) diagnostics.push({ severity: 'warn', code: 'WEIGHT_DEFAULT_MATERIAL_UNKNOWN', message: `Segment ${seg.id}: material "${seg.pipe.material ?? ''}" has no default density. Enter it.`, data: { segmentId: seg.id } });
    fill(seg.contents, 'fluidDensity_kg_m3', s.fluidDensity_kg_m3, () => note('Fluid density', s.fluidDensity_kg_m3, 'kg/m³', s.fluidDensity_kg_m3 === 1000 ? 'assumed water-filled' : 'project default'));
    if (seg.insulation.thickness_mm == null && seg.insulation.density_kg_m3 == null) fill(seg.insulation, 'thickness_mm', 0, () => note('Insulation thickness', 0, 'mm', 'assumed bare (no insulation)'));
    const type = typeOf(seg);
    let bareFlange = false;
    if (seg.component.componentWeight_kg == null && (type === 'VALVE' || type === 'FLANGE')) {
      const typeDesc = type === 'VALVE' ? s.valveType : s.flangeType;
      const rating = Number(seg.lineClass?.ratingClass) || s.ratingClass;
      const ratingNote = Number(seg.lineClass?.ratingClass) ? `class ${rating}` : `class ${rating} (assumed)`;
      const hit = dn ? lookupComponentWeight(typeDesc, dn, rating) : null;
      if (hit) {
        seg.component.componentWeight_kg = hit.weight_kg;
        seg.component.weightIncludesBody = true;
        bareFlange = type === 'FLANGE' && hit.source === PCD_FLANGE_WEIGHTS;
        note(`${type === 'VALVE' ? 'Valve' : 'Flange'} weight`, hit.weight_kg, 'kg', `${hit.source}: ${typeDesc}, DN ${dn}, ${ratingNote}`);
      } else {
        diagnostics.push({ severity: 'warn', code: 'WEIGHT_DEFAULT_COMPONENT_NOT_FOUND', message: `Segment ${seg.id}: no ${typeDesc} weight for DN ${dn ?? '?'} class ${rating}. Enter the weight.`, data: { segmentId: seg.id, typeDesc, dn, rating } });
      }
    } else if (seg.component.componentWeight_kg == null && FITTING_TYPES.has(type)) {
      fill(seg.component, 'componentWeight_kg', 0, () => note('Fitting weight', 0, 'kg', 'counted as pipe of the same length'));
    }
    // A flange placed from the catalog holds PCD's bare weight too. A weight the user entered, and a
    // LOADCALC flange weight (which already holds half a bolt set), stay as they are.
    bareFlange ||= type === 'FLANGE' && seg.propertySource === PCD_FLANGE_WEIGHTS && [...pcdFlangeWeights].some(([key, kg]) => key.endsWith(`|${dn}|${Number(seg.lineClass?.ratingClass)}`) && kg === seg.component.componentWeight_kg);
    if (paired && bareFlange) {
      const rating = Number(seg.lineClass?.ratingClass) || s.ratingClass, set = lookupBoltSet(dn, rating, seg.lineClass?.faceType);
      if (set) {
        const half = paired.has(seg.id), kg = half ? set.weight_kg / 2 : set.weight_kg;
        seg.component.componentWeight_kg += kg;
        note('Bolt weight', Number(kg.toFixed(3)), 'kg', `PCD flange table: ${set.count} bolts ${set.size} in with nuts, DN ${dn}, class ${rating}, ${set.face}; ${half ? 'half the set, the mating flange carries the other half' : 'the full set'}`);
      } else diagnostics.push({ severity: 'warn', code: 'WEIGHT_DEFAULT_BOLTS_NOT_FOUND', message: `Segment ${seg.id}: PCD lists no bolt weight for DN ${dn} class ${rating}. Its flange weight is without bolts.`, data: { segmentId: seg.id, dn, rating } });
    }
    return seg;
  });
  return { model: { ...model, segments }, defaultsUsed, diagnostics };
}
