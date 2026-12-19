import weightRows from '../../vendors/loadcalc-master-data/wtValveweights.json' with { type: 'json' };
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

/**
 * Catalog weight for a type, DN and rating class (flanged ends). Weld-neck and blind flanges come
 * from PCD (S5b), which lists the bare B16.5 flange. Everything else, and the sizes PCD lacks,
 * comes from the LOADCALC master: valves (its gate valves equal PCD's), ESDV and XCV, series A and
 * B flanges, spectacle blinds, and blinds above NPS 24.
 */
export function lookupComponentWeight(typeDesc, dn, ratingClass) {
  const row = weightRows.find((r) => r.TypeDesc === typeDesc && r.DN === dn && r.Rating === Number(ratingClass) && r['RF/RTJ KG'] > 0);
  const flange = pcdFlangeWeights.get(`${PCD_FLANGE_SUBTYPE[typeDesc]}|${dn}|${Number(ratingClass)}`);
  if (!row && !flange) return null;
  return { weight_kg: flange ?? row['RF/RTJ KG'], source: flange ? PCD_FLANGE_WEIGHTS : LOADCALC_WEIGHTS, faceToFace_mm: row?.['RF-F/F'] || null, row: row ?? null };
}

/** Through-body catalog dimensions and dry mass for inline placement. */
export function inlineCatalogRows(dn, face) {
  const seen = new Set();
  const lengthKey = face === 'RTJ' ? 'RTJ F/F' : 'RF-F/F';
  return weightRows.flatMap(row => {
    if (row.DN !== dn || !(row.Rating > 0 && row[lengthKey] > 0 && row['RF/RTJ KG'] > 0)) return [];
    const type = /\bvalve\b/i.test(row.TypeDesc) ? 'VALVE' : /^Weldneck Flange/i.test(row.TypeDesc) ? 'FLANGE' : null;
    if (!type) return [];
    const id = `${row.Type}-${row.DN}-${row.Rating}-${face}`;
    if (seen.has(id)) return [];
    seen.add(id);
    const { weight_kg, source } = lookupComponentWeight(row.TypeDesc, dn, row.Rating);
    return [{ id, type, face, name: row.TypeDesc, rating: row.Rating, length_mm: row[lengthKey], weight_kg, source }];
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
  const segments = (model.segments || []).map((input) => {
    const seg = structuredClone(input);
    seg.pipe ??= {}; seg.contents ??= {}; seg.insulation ??= {}; seg.component ??= {};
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
    const type = String(seg.type || 'PIPE').toUpperCase();
    if (seg.component.componentWeight_kg == null && (type === 'VALVE' || type === 'FLANGE')) {
      const typeDesc = type === 'VALVE' ? s.valveType : s.flangeType;
      const rating = Number(seg.lineClass?.ratingClass) || s.ratingClass;
      const ratingNote = Number(seg.lineClass?.ratingClass) ? `class ${rating}` : `class ${rating} (assumed)`;
      const hit = dn ? lookupComponentWeight(typeDesc, dn, rating) : null;
      if (hit) {
        seg.component.componentWeight_kg = hit.weight_kg;
        seg.component.weightIncludesBody = true;
        note(`${type === 'VALVE' ? 'Valve' : 'Flange'} weight`, hit.weight_kg, 'kg', `${hit.source}: ${typeDesc}, DN ${dn}, ${ratingNote}`);
      } else {
        diagnostics.push({ severity: 'warn', code: 'WEIGHT_DEFAULT_COMPONENT_NOT_FOUND', message: `Segment ${seg.id}: no ${typeDesc} weight for DN ${dn ?? '?'} class ${rating}. Enter the weight.`, data: { segmentId: seg.id, typeDesc, dn, rating } });
      }
    } else if (seg.component.componentWeight_kg == null && FITTING_TYPES.has(type)) {
      fill(seg.component, 'componentWeight_kg', 0, () => note('Fitting weight', 0, 'kg', 'counted as pipe of the same length'));
    }
    return seg;
  });
  return { model: { ...model, segments }, defaultsUsed, diagnostics };
}
