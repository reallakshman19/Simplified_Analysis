import { PSI_TO_MPA } from '../units.js';
import { readFinite } from '../../validation/preSolveChecks.js';
import { circularSection } from './sectionProps.js';
import { interpolateCurve, validCurve } from './materialProps.js';

export const B165_RATINGS_PSI = Object.freeze({
  '150#': [[-20, 285], [100, 285], [200, 260], [300, 230], [400, 200], [500, 170], [600, 140], [700, 110], [800, 80]],
  '300#': [[-20, 740], [100, 740], [200, 680], [300, 655], [400, 635], [500, 605], [600, 570], [700, 530], [800, 410]],
  '600#': [[-20, 1480], [100, 1480], [200, 1360], [300, 1310], [400, 1265], [500, 1205], [600, 1135], [700, 1060], [800, 825]],
});

const FLANGE_RATIO = Object.freeze({ 150: 1.5, 300: 1.75, 400: 1.85, 600: 2.0, 900: 2.0, 1500: 2.0, 2500: 2.25 });
const SCH_ALIAS = new Map([['STANDARD', 'STD'], ['XH', 'XS']]);
const readTag = (node) => (node && typeof node === 'object' && 'value' in node ? node.value : node);

// Keep the isolated solver independent of the application DB runtime.
// A grade-only reference duplicates its matching unweighted dimension record.
function pipeDimensionRecords(rows, sectionKey) {
  const sources = new Map(rows.filter(row => row.id && !row.dimensionRowId).map(row => [row.id,row]));
  return rows.filter(row => {
    const source = sources.get(row.dimensionRowId);
    return !source || readTag(row.weightKgPerM) != null || sectionKey(row) !== sectionKey(source);
  });
}

export function parseNps(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const clean = String(raw ?? '').replace(/([½¼¾⅛⅜⅝⅞])/g,(_,f)=>' '+({'½':'1/2','¼':'1/4','¾':'3/4','⅛':'1/8','⅜':'3/8','⅝':'5/8','⅞':'7/8'}[f])).replace(/["'\s]+/g, ' ').replace(/^0\+/, '').trim();
  if (!clean) return null;
  const direct = Number(clean);
  if (Number.isFinite(direct)) return direct;
  const plus = /^(\d+)\+(\d+)\/(\d+)$/.exec(clean);
  if (plus && Number(plus[3])) return Number(plus[1]) + Number(plus[2]) / Number(plus[3]);
  const space = /^(\d+)\s+(\d+)\/(\d+)$/.exec(clean);
  if (space && Number(space[3])) return Number(space[1]) + Number(space[2]) / Number(space[3]);
  const frac = /^(\d+)\/(\d+)$/.exec(clean);
  if (frac && Number(frac[2])) return Number(frac[1]) / Number(frac[2]);
  return null;
}

export function normalizeSchedule(sch) {
  const s = String(sch ?? '').trim().toUpperCase().replace(/^SCH(?:EDULE)?[\s.-]*/i, '');
  return SCH_ALIAS.get(s) || s.replace(/^(\d+)\.0+$/, '$1');
}

export function normalizeClass(cls = '150#') {
  const m = /(\d+)/.exec(String(cls ?? ''));
  return m ? m[1] : '';
}

export function resolveCatalogPipe(sizeNps, schedule, assets = {}) {
  const nps = parseNps(sizeNps);
  const sch = normalizeSchedule(schedule);
  const rows = Array.isArray(assets.pipeRows) ? assets.pipeRows : [];
  if (nps === null || !sch) return { missing: true, dataSource: 'MISSING_DATA', odMm: null, wallMm: null, OD: null, wallIn: null };
  const matches = rows.filter((r) => {
    const rn = parseNps(r.nps);
    return rn !== null && Math.abs(rn - nps) < 1e-6 && normalizeSchedule(r.schedule) === sch;
  });
  const dimensionKey=r=>[readFinite(readTag(r.odMm??r.dimensions?.odMm)),readFinite(readTag(r.wallMm??r.dimensions?.wallMm))].join('|');
  const candidates=pipeDimensionRecords(matches,dimensionKey);
  const exact=candidates[0];
  if (!exact) return { missing: true, dataSource: 'MISSING_DATA', odMm: null, wallMm: null, OD: null, wallIn: null };
  if(candidates.some(r=>dimensionKey(r)!==dimensionKey(exact)))return {missing:true,dataSource:'AMBIGUOUS_SECTION',odMm:null,wallMm:null,OD:null,wallIn:null,candidateIds:candidates.map(r=>r.id??null)};
  const odMm = readFinite(readTag(exact.odMm ?? exact.dimensions?.odMm));
  const wallMm = readFinite(readTag(exact.wallMm ?? exact.dimensions?.wallMm));
  const OD = odMm / 25.4;
  const wallIn = wallMm / 25.4;
  const sec = circularSection({ od: OD, wall: wallIn });
  if (!sec) return { missing: true, dataSource: 'INVALID_SECTION', odMm: null, wallMm: null, OD: null, wallIn: null };
  const candidateIds=candidates.map(r=>r.id??null),weightValues=candidates.map(r=>readFinite(readTag(r.weightKgPerM))),sameWeight=weightValues.every(v=>v===weightValues[0]),uniqueSource=candidates.length===1;
  const warnings=[...(uniqueSource?[]:['Multiple exact dimension records; source identity not unique.']),...(sameWeight?[]:['Conflicting exact dry weight values; catalog dry weight unavailable.'])];
  return { schedule: normalizeSchedule(exact.schedule), source: uniqueSource?exact.source ?? exact.provenance?.source ?? null:null, weightKgPerM: sameWeight?weightValues[0]:null,candidateIds,warnings, missing: false, dataSource: 'pipedata-db', odMm, wallMm, OD, wallIn, I: sec.inertia, Z: sec.sectionModulus, A: sec.area, r2: sec.meanRadius, sourceId: uniqueSource?exact.id ?? null:null,provenance:uniqueSource?exact.provenance??null:null,nps };
}

// One explicit/catalog dimension precedence for rack sizing and physical geometry.
export function resolveRackLineSection(line={},assets={}){
 const catalog=resolveCatalogPipe(line.sizeNps,line.schedule,assets);
 const odMm=readFinite(line.odMm)??(readFinite(line.OD??line.pipeProps?.OD)!==null?readFinite(line.OD??line.pipeProps?.OD)*25.4:catalog.odMm);
 const wallMm=readFinite(line.wallMm)??(readFinite(line.t??line.pipeProps?.t)!==null?readFinite(line.t??line.pipeProps?.t)*25.4:catalog.wallMm);
 const sec=circularSection({od:odMm,wall:wallMm});
 const matches=sec&&!catalog.missing&&Math.abs(odMm-catalog.odMm)<1e-6&&Math.abs(wallMm-catalog.wallMm)<1e-6;
 return {missing:!sec,odMm,wallMm,OD:sec?odMm/25.4:null,wallIn:sec?wallMm/25.4:null,sourceId:matches?catalog.sourceId:null,source:matches?catalog.source:null,weightKgPerM:matches?catalog.weightKgPerM:null,catalog,sectionBasis:!sec?'UNAVAILABLE':matches?'CATALOG_SECTION':'EXPLICIT_SECTION'};
}

export function resolveCatalogFlange(line = {}, assets = {}) {
  if (line.hasFlange === false) return { missing: false, applicable: false, flangeOdMm: 0, flgRadIn: 0, dataSource: 'none' };
  const overrideMm = readFinite(line.flangeOdMm);
  if (overrideMm !== null && overrideMm > 0) {
    return { missing: false, applicable: true, flangeOdMm: overrideMm, flgRadIn: overrideMm / 50.8, dataSource: 'explicit' };
  }
  const nps = parseNps(line.sizeNps);
  const cls = normalizeClass(line.flange ?? '');
  const rows = Array.isArray(assets.flangeRows) ? assets.flangeRows : [];
  const matches = nps === null || !cls ? [] : rows.filter((r) => {
    const rn = parseNps(r.nps);
    const od = readFinite(readTag(r.flangeOdMm ?? r.dimensions?.outerDiaMm));
    return rn !== null && Math.abs(rn - nps) < 1e-6 && normalizeClass(r.classRating) === cls && od > 0;
  });
  const subtype=String(line.flangeSubtype??'').trim().toUpperCase();
  const candidates=subtype?matches.filter(r=>String(r.subtype??'').toUpperCase()===subtype):matches;
  if(candidates.length){
    const diameter=r=>readFinite(readTag(r.flangeOdMm??r.dimensions?.outerDiaMm));
    const odMm=diameter(candidates[0]),candidateIds=candidates.map(r=>r.id??null);
    if(candidates.some(r=>Math.abs(diameter(r)-odMm)>1e-6))return {missing:true,applicable:true,flangeOdMm:null,flgRadIn:null,dataSource:'AMBIGUOUS_FLANGE_DIMENSIONS',candidateIds,warnings:['Different flange outside diameters match the declared size/class. Enter the actual flange OD or exact subtype.']};
    return {missing:false,applicable:true,flangeOdMm:odMm,flgRadIn:odMm/50.8,dataSource:'pipedata-db',sourceId:candidates.length===1?candidateIds[0]:null,candidateIds,warnings:candidates.length>1?['Flange OD agrees, but catalog identity is not unique.']:[]};
  }
  if(subtype)return {missing:true,applicable:true,flangeOdMm:null,flgRadIn:null,dataSource:'MISSING_FLANGE_SUBTYPE',warnings:['Declared flange subtype not found; no other type substituted.']};
  if (line.allowFlangeRatioEstimate && nps > 0 && Object.hasOwn(FLANGE_RATIO,Number(cls))) {
    const radIn = (nps * FLANGE_RATIO[Number(cls)]) / 2;
    return { missing: false, applicable: true, flangeOdMm: radIn * 50.8, flgRadIn: radIn, dataSource: 'ESTIMATE_B16_5_RATIO' };
  }
  return { missing: true, applicable: true, flangeOdMm: null, flgRadIn: null, dataSource: 'MISSING_DATA' };
}

export function resolveFlangePressureBasis(spec = {}, assets = {}) {
  const userPsi = readFinite(spec.ratingPsi);
  const userGasketMm = readFinite(spec.gasketDiameterMm);
  const cls = `${normalizeClass(spec.class ?? '')}#`;
  const group = typeof spec.materialGroup === 'string' ? spec.materialGroup.trim() : '';
  const custom = assets.flangeRatingTables?.[group]?.[cls];
  const table = B165_RATINGS_PSI[cls];
  const warnings = [];
  let ratingPsi = userPsi > 0 ? userPsi : null;
  let ratingSource = ratingPsi !== null ? 'USER_OVERRIDE' : 'UNAVAILABLE';
  if (ratingPsi === null && group && custom && validCurve(custom.curve) && custom.curve.every(([, p]) => p > 0)
      && typeof custom.source === 'string' && custom.source.trim()) {
    ratingPsi = interpolateCurve(custom.curve, readFinite(spec.temperatureF), 'unavailable');
    ratingSource = ratingPsi > 0 ? 'MATERIAL_GROUP_TABLE' : 'UNAVAILABLE';
    if (ratingPsi === null) warnings.push('Temperature missing or outside supplied material-group pressure-rating table.');
  } else if (ratingPsi === null && spec.allowScreeningTable === true && table) {
    const temp = readFinite(spec.temperatureF);
    ratingPsi = interpolateCurve(table, temp, 'unavailable');
    ratingSource = ratingPsi > 0 ? 'ASME_B16_5_SCREENING_TABLE' : 'UNAVAILABLE';
    warnings.push('Generic class screening table is not a material-group-specific pressure rating.');
    if (ratingPsi === null) warnings.push('Temperature missing or outside pressure-rating table; no endpoint rating substituted.');
  }
  if (ratingPsi === null && !warnings.length) warnings.push('Pressure rating unavailable; provide a source-backed material-group table or explicit rating.');
  const gasketGIn = userGasketMm > 0 ? userGasketMm / 25.4 : readFinite(spec.gasketGIn);
  const gasketSource = gasketGIn > 0 ? (userGasketMm > 0 ? 'USER_OVERRIDE' : 'SPEC_INPUT') : 'UNAVAILABLE';
  return { ratingPsi, gasketGIn, ratingSource, gasketSource, materialGroup: group || null, source: ratingSource === 'MATERIAL_GROUP_TABLE' ? custom.source : null, warnings, ratingMPa: ratingPsi ? ratingPsi * PSI_TO_MPA : null };
}

