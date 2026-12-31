import { catalogFamily, catalogSubtype, catalogEnd, catalogPair, catalogRating, catalogSchedule } from './catalogIdentity.js';
const norm = (value) => String(value ?? '').trim().toUpperCase();
const same = (a, b) => norm(a) === norm(b);

export function isFacingApplicable(filters = {}) {
  return !filters.facing || !same(filters.component, 'VALVE') || !filters.endType || ['FLANGED','LUG'].includes(canonEnd(filters.endType)) || same(filters.facing, 'NA');
}

export function getRowSubtype(row = {}) {
  return catalogSubtype(row);
}

export function filterPipeSpecRows(rows = [], filters = {}) {
  return rows.filter((row) => rowMatchesFilters(row, filters));
}

export function rowMatchesFilters(row = {}, filters = {}) {
  if (filters.component && !same(catalogFamily(row), filters.component)) return false;
  if (filters.subtype && !matchSubtype(getRowSubtype(row), filters.subtype)) return false;
  if (filters.valveType && !matchValve(row.valveType ?? getRowSubtype(row), filters.valveType)) return false;
  if (filters.flangeType && !same(row.flangeType ?? getRowSubtype(row), filters.flangeType)) return false;
  if (filters.fittingType && !matchFitting(row.fittingType ?? getRowSubtype(row), filters.fittingType)) return false;
  if (filters.reducerType && !same(row.reducerType ?? getRowSubtype(row), filters.reducerType)) return false;
  if (filters.oletType && !same(row.oletType ?? getRowSubtype(row), filters.oletType)) return false;
  if (filters.gasketType && !same(getRowSubtype(row), filters.gasketType)) return false;
  if (filters.lineBlankType && !same(getRowSubtype(row), filters.lineBlankType)) return false;
  if (filters.supportKind && !same(getRowSubtype(row), filters.supportKind)) return false;
  if (filters.endType && !same(canonEnd(catalogEnd(row)), canonEnd(filters.endType))) return false;
  if (filters.facing && !same(row.facing, filters.facing)) return false;
  if (filters.classRating && !same(row.classRating, stripClass(filters.classRating))) return false;
  if (filters.nps && !matchNpsFilter(row, filters.nps)) return false;
  if (filters.dn && (row.dn == null || Number(row.dn) !== Number(filters.dn))) return false;
  if (filters.schedule && !matchScheduleFilter(row, filters.schedule)) return false;
  if (filters.pressureRating && !same(catalogRating(row), stripClass(filters.pressureRating))) return false;
  for (const key of ['standard','materialFamily','dataStatus','attachmentRule','ringNo']) {
    if (filters[key] && !same(filterValue(row,key),filters[key])) return false;
  }
  return true;
}

export function getDashboardCounts(rows = [], filters = {}) {
  return {
    components: countBy(rows, (row) => row.componentType ?? row.component ?? row.componentFamily ?? row.family),
    subtypes: countBy(filterPipeSpecRows(rows, withoutKeys(filters, ['subtype', 'valveType'])), getRowSubtype),
    endTypes: countBy(filterPipeSpecRows(rows, withoutKeys(filters, ['endType'])), catalogEnd),
    facings: countBy(filterPipeSpecRows(rows, withoutKeys(filters, ['facing'])), (row) => row.facing),
    classes: countBy(filterPipeSpecRows(rows, withoutKeys(filters, ['classRating'])), (row) => row.classRating),
    schedules: countBy(filterPipeSpecRows(rows, withoutKeys(filters, ['schedule'])), (row) => row.schedule ?? row.largeSchedule ?? row.scheduleOrRating),
    sizes: countBy(filterPipeSpecRows(rows, withoutKeys(filters, ['nps','dn'])), rowSizeValue),
  };
}

export function getSelectedPipeSpecRow(rows = [], selectedRowId) {
  return rows.find((row) => row.id === selectedRowId) ?? null;
}

export function toDashboardFilterPatch(filters = {}) {
  const subtype = filters.subtype ?? filters.valveType ?? filters.flangeType ?? filters.fittingType
    ?? filters.reducerType ?? filters.oletType ?? filters.gasketType ?? filters.lineBlankType ?? filters.supportKind ?? null;
  const schedule = filters.schedule ?? filters.largeSchedule ?? filters.scheduleOrRating ?? null;
  const rating = filters.pressureRating ?? catalogRating({componentType:filters.component,schedule});
  return {
    component: filters.component ?? null,
    subtype,
    endType: filters.endType ?? filters.endConnection ?? null,
    facing: filters.facing ?? null,
    classRating: filters.classRating ? stripClass(filters.classRating) : null,
    nps: filters.nps == null ? null : String(filters.nps),
    dn: filters.dn ?? null,
    schedule: rating && String(schedule) === String(rating) ? null : schedule,
    pressureRating: rating ?? null,
    standard: filters.standard ?? null,
    materialFamily: filters.materialFamily ?? null,
    dataStatus: filters.dataStatus ?? null,
    attachmentRule: filters.attachmentRule ?? null,
    ringNo: filters.ringNo ?? null,
  };
}

function stripClass(value) {
  return String(value ?? '').toUpperCase().replace(/^CL\s*/, '');
}

export function rowSizeValue(row = {}) {
  const pair = catalogPair(row);
  if (pair) return pair.join('x');
  if (row.nps) return row.nps;
  return row.largeNps ?? null;
}

function matchSubtype(actual, expected) {
  return matchValve(actual, expected) || matchFitting(actual, expected);
}

function matchValve(actual, expected) {
  if (same(actual, expected)) return true;
  if (same(expected, 'BUTTERFLY')) return same(actual, 'BUTTERFLY_WAFER') || same(actual, 'BUTTERFLY_LUG');
  return same(expected, 'CHECK') && (same(actual, 'SWING_CHECK') || same(actual, 'WAFER_CHECK'));
}

function matchFitting(actual, expected) {
  if (same(actual, expected)) return true;
  if (same(expected, 'ELBOW_90_LR') && same(actual, 'ELBOW_90')) return true;
  if (same(expected,'THREADED_PLUG')) return ['SQUARE_HEAD_PLUG','HEX_HEAD_PLUG','ROUND_HEAD_PLUG'].some(t=>same(actual,t));
  if (same(expected,'BUSHING')) return ['HEX_HEAD_BUSHING','FLUSH_BUSHING'].some(t=>same(actual,t));
  if (same(expected,'RETURN_180')) return same(actual,'RETURN_180_LR') || same(actual,'RETURN_180_SR');
  if (same(expected,'STUB_END')) return same(actual,'STUB_END_SHORT') || same(actual,'STUB_END_LONG');
  return same(expected, 'TEE') && (same(actual, 'TEE_STRAIGHT') || same(actual, 'TEE_REDUCING'));
}

function canonEnd(value) {
  const s=norm(value).replace(/[\s_-]/g,'');
  return ({BW:'BUTTWELD',SW:'SOCKETWELD',FLG:'FLANGED',FL:'FLANGED'})[s]||s;
}
function npsPart(value) {
  const s=String(value??'').replace(/["']/g,'').replace(/^\s+|\s+$/g,'');
  const mixed=/^(\d+)[+\s-](\d+)\/(\d+)$/.exec(s);
  const frac=/^(\d+)\/(\d+)$/.exec(s);
  if(mixed&&Number(mixed[3]))return Number(mixed[1])+Number(mixed[2])/Number(mixed[3]);
  if(frac&&Number(frac[2]))return Number(frac[1])/Number(frac[2]);
  return /^\d+(?:\.\d+)?$/.test(s)?Number(s):null;
}
export function sameNpsValue(a,b) {
  if(a==null||b==null||a===''||b==='')return false;
  const left=String(a).split(/[x×]/i).map(npsPart),right=String(b).split(/[x×]/i).map(npsPart);
  return left.length===right.length&&left.every((v,i)=>v!=null&&v===right[i]);
}
function matchNpsFilter(row, expected) {
  const parts=String(expected).split(/[x×]/i).map(npsPart);
  if(parts.some(v=>v==null))return false;
  const pair = catalogPair(row);
  if(parts.length===2)return !!pair && pair.every((p,i)=>npsPart(p)===parts[i]);
  return parts.length===1&&(npsPart(row.nps)===parts[0]||npsPart(pair?.[0]??row.largeNps)===parts[0]);
}

function canonSchedule(value) {
  const s = norm(value);
  if (s === 'SCHSTD') return 'STD';
  if (s === 'SCHXS') return 'XS';
  if (s === 'SCHXXS') return 'XXS';
  return s.replace(/^SCH\s*/, '');
}

function matchScheduleFilter(row, expected) {
  return canonSchedule(row.schedule ?? row.largeSchedule ?? row.scheduleOrRating) === canonSchedule(expected);
}

function withoutKeys(source, keys) {
  const next = { ...source };
  for (const key of keys) delete next[key];
  return next;
}

function countBy(rows, getter) {
  return rows.reduce((acc, row) => {
    const key = getter(row);
    if (key != null && key !== '') acc[String(key)] = (acc[String(key)] ?? 0) + 1;
    return acc;
  }, {});
}

// Facets use the same values and matching rules as the result table.
export function filterValue(row, key) {
  if (key === 'subtype') return catalogSubtype(row);
  if (key === 'endType') return catalogEnd(row);
  if (key === 'nps') return rowSizeValue(row);
  if (key === 'schedule') return catalogSchedule(row);
  if (key === 'pressureRating') return catalogRating(row);
  if (key === 'standard') return row.standard ?? row.provenance?.standard;
  if (key === 'dataStatus') return row.dataStatus ?? row.status ?? row.provenance?.dataStatus;
  return row[key];
}
const facetKey = (key,value) => {
  if (key === 'nps') {
    const parts=String(value).split(/[x×]/i).map(npsPart);
    return parts.every(p=>p!=null)?parts.join('x'):norm(value);
  }
  if (key === 'endType') return canonEnd(value);
  if (key === 'schedule') return canonSchedule(value);
  return norm(value);
};
export function catalogFacet(rows = [], filters = {}, key) {
  const scope = withoutKeys(filters, key === 'nps' || key === 'dn' ? ['nps','dn']
    : key === 'subtype' ? ['subtype','valveType','flangeType','fittingType','reducerType','oletType','gasketType','supportKind','lineBlankType'] : [key]);
  const values = new Map();
  for (const row of rows) {
    const value = filterValue(row,key);
    if (value == null || value === '') continue;
    const k=facetKey(key,value);
    if (!values.has(k)) values.set(k,{value:String(value),count:0});
    if (rowMatchesFilters(row,scope)) values.get(k).count++;
  }
  return [...values.values()];
}
// On an incompatible manual selection keep the latest intent, then retain
// compatible earlier selections. Never hide catalog records behind stale facets.
export function reconcileCatalogSelection(rows, previous, key, value) {
  const next = {...previous,[key]:value || null};
  if (key === 'nps') next.dn=null;
  if (key === 'dn') next.nps=null;
  if (!value || !rows.length || filterPipeSpecRows(rows,next).length) return next;
  const retained = {component:next.component,[key]:value};
  if (!filterPipeSpecRows(rows,retained).length) return next;
  for (const [field,selection] of Object.entries(next)) {
    if (field === 'component' || field === key || !selection) continue;
    if (filterPipeSpecRows(rows,{...retained,[field]:selection}).length) retained[field]=selection;
  }
  return Object.fromEntries(Object.keys(next).map(field=>[field,retained[field]??null]));
}
