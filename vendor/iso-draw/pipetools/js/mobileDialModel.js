import { catalogFacet, filterPipeSpecRows, isFacingApplicable } from './pipespecFilters.js';
import { factFromPaths, primaryDimensionFact, primaryWeightFact, formatFact } from './dimensionDisplay.js';

const SCHED_ORDER = ['5', '5S', '10', '10S', '20', '30', 'STD', '40', '40S', 'XS', '60', '80', '80S', '100', '120', '140', '160', 'XXS'];
const PAIRED_SUBTYPES = new Set(['CONCENTRIC', 'ECCENTRIC', 'UNKNOWN', 'TEE_REDUCING', 'SWAGE_NIPPLE', 'PRESSURE_SAFETY']);

export const prettyDialLabel = (value) => String(value ?? '').replaceAll('_', ' ');

export function displayDialNps(value) {
  return String(value ?? '').replace(/^0\+/, '').replaceAll('+', ' ').trim();
}

export function parseDialNpsNumber(value) {
  const clean = displayDialNps(value).replace(/["']/g, '').trim();
  if (!clean) return NaN;
  const direct = Number(clean);
  if (Number.isFinite(direct)) return direct;
  const mixed = /^(\d+)\s+(\d+)\/(\d+)$/.exec(clean);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const frac = /^(\d+)\/(\d+)$/.exec(clean);
  return frac && Number(frac[2]) ? Number(frac[1]) / Number(frac[2]) : NaN;
}

function sortByOrder(items, sorter) {
  return [...items].sort((a, b) => sorter(a.value, b.value));
}

function compareNps(a, b) {
  const [pa, pb] = [String(a).split(/[x×]/i), String(b).split(/[x×]/i)];
  const [na, nb] = [parseDialNpsNumber(pa[0]), parseDialNpsNumber(pb[0])];
  if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
  if (pa.length === 2 && pb.length === 2) {
    const [sa, sb] = [parseDialNpsNumber(pa[1]), parseDialNpsNumber(pb[1])];
    if (Number.isFinite(sa) && Number.isFinite(sb) && sa !== sb) return sa - sb;
  }
  return String(a).localeCompare(String(b), undefined, { numeric: true });
}

function compareSchedule(a, b) {
  const [sa, sb] = [String(a).toUpperCase().replace(/^SCH\s*/, ''), String(b).toUpperCase().replace(/^SCH\s*/, '')];
  const [ia, ib] = [SCHED_ORDER.indexOf(sa), SCHED_ORDER.indexOf(sb)];
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return compareNps(sa, sb);
}

function withAllItem(items, activeValue) {
  const total = items.reduce((n, item) => n + (item.count || 0), 0);
  const all = { value: '', label: 'ALL', count: total, available: true };
  return { items: [all, ...items], activeValue: activeValue ?? '' };
}

export function buildLeftDialModel(allRows = [], filters = {}) {
  const component = String(filters?.component ?? 'VALVE').toUpperCase();
  if (component === 'PIPE') {
    const raw = sortByOrder(catalogFacet(allRows, filters, 'schedule'), compareSchedule)
      .map((x) => ({ value: x.value, label: `SCH ${x.value}`, count: x.count, available: x.count > 0 }));
    return { filterKey: 'schedule', label: 'Schedule', morphed: true, ...withAllItem(raw, filters?.schedule) };
  }
  const raw = sortByOrder(catalogFacet(allRows, filters, 'subtype'), (a, b) => String(a).localeCompare(String(b)))
    .map((x) => ({ value: x.value, label: prettyDialLabel(x.value), count: x.count, available: x.count > 0 }));
  return { filterKey: 'subtype', label: 'Sub Type', morphed: false, ...withAllItem(raw, filters?.subtype) };
}

function subtypeScopedRows(allRows, filters) {
  if (!filters?.subtype) return allRows;
  const scoped = filterPipeSpecRows(allRows, { component: filters.component, subtype: filters.subtype });
  return scoped.length ? scoped : allRows;
}

export function buildRightDialModel(allRows = [], filters = {}) {
  const component = String(filters?.component ?? '').toUpperCase();
  const subtype = String(filters?.subtype ?? '').toUpperCase();
  const scoped = subtypeScopedRows(allRows, filters);
  if (component === 'GASKET' && subtype === 'RTJ') {
    const rings = sortByOrder(catalogFacet(scoped, filters, 'ringNo'), compareNps)
      .map((x) => ({ value: x.value, label: x.value, count: x.count, available: x.count > 0 }));
    const prefixes = ['R', 'RX', 'BX'].filter((p) => rings.some((r) => r.value.startsWith(p + '-')));
    const jumps = prefixes.map((p) => ({ label: p, target: rings.find((r) => r.value.startsWith(p + '-'))?.value ?? '' }));
    return { filterKey: 'ringNo', label: 'Ring No.', paired: false, branches: [], jumps, ...withAllItem(rings, filters?.ringNo) };
  }
  const npsFacets = catalogFacet(scoped, filters, 'nps');
  const hasPairs = npsFacets.some((x) => /[x×]/i.test(x.value));
  const paired = hasPairs && (component === 'REDUCER' || component === 'VALVE' || PAIRED_SUBTYPES.has(subtype));
  if (paired) return buildPairedRightDial(npsFacets, filters, component === 'VALVE' && !subtype ? 'Pipe Size' : 'Run Size');
  const items = sortByOrder(npsFacets, compareNps)
    .map((x) => ({ value: x.value, label: `${displayDialNps(x.value)}"`, count: x.count, available: x.count > 0 }));
  const jumps = buildSizeJumps(items);
  return { filterKey: 'nps', label: 'Pipe Size', paired: false, branches: [], jumps, ...withAllItem(items, filters?.nps) };
}

function buildPairedRightDial(npsFacets, filters, label = 'Run Size') {
  const runMap = new Map();
  const branchMap = new Map();
  const activeParts = String(filters?.nps ?? '').split(/[x×]/i).filter(Boolean);
  const activeRun = activeParts[0] ?? '';
  for (const entry of npsFacets) {
    const parts = String(entry.value).split(/[x×]/i).map((s) => s.trim());
    const run = parts[0];
    if (!run) continue;
    const prev = runMap.get(run) ?? { value: run, label: `${displayDialNps(run)}"`, count: 0, available: false };
    prev.count += entry.count;
    if (entry.count > 0) prev.available = true;
    runMap.set(run, prev);
    if (parts[1] && (!activeRun || activeRun === run)) {
      const bKey = parts[1];
      const bPrev = branchMap.get(bKey) ?? { value: bKey, label: `${displayDialNps(bKey)}"`, count: 0, available: false };
      bPrev.count += entry.count;
      if (entry.count > 0) bPrev.available = true;
      branchMap.set(bKey, bPrev);
    }
  }
  const runs = sortByOrder([...runMap.values()], compareNps);
  const branches = sortByOrder([...branchMap.values()], compareNps);
  return {
    filterKey: 'nps', label, paired: true,
    activeRun, activeBranch: activeParts[1] ?? '',
    branches: branches.length ? [{ value: '', label: 'ALL', count: runs.reduce((n, r) => n + r.count, 0), available: true }, ...branches] : [],
    jumps: buildSizeJumps(runs), ...withAllItem(runs, activeRun),
  };
}

function buildSizeJumps(items) {
  if (items.length <= 28) return [];
  const bands = [['≤2"', 0, 2], ['3–8"', 2.1, 8], ['10–24"', 8.1, 24], ['26"+', 24.1, 999]];
  return bands.map(([label, lo, hi]) => {
    const hit = items.find((i) => { const n = parseDialNpsNumber(i.value); return Number.isFinite(n) && n >= lo && n <= hi; });
    return hit ? { label, target: hit.value } : null;
  }).filter(Boolean);
}

export function buildHorizontalDialModel(allRows = [], filters = {}, rightDial = null, preferBranch = false) {
  const component = String(filters?.component ?? 'VALVE').toUpperCase();
  const scoped = subtypeScopedRows(allRows, filters);
  if (rightDial?.paired && rightDial.activeRun && rightDial.branches.length > 1 && preferBranch) {
    return {
      filterKey: 'npsBranch', label: 'Branch', canToggleBranch: true, mode: 'branch',
      items: rightDial.branches, activeValue: rightDial.activeBranch ?? '',
    };
  }
  const candidates = component === 'PIPE' ? ['materialFamily', 'dataStatus']
    : ['VALVE', 'FLANGE', 'GASKET', 'LINE_BLANK'].includes(component) ? ['classRating', 'pressureRating']
    : ['schedule', 'pressureRating'];
  for (const key of candidates) {
    const raw = catalogFacet(scoped, filters, key);
    if (!raw.length) continue;
    const sorter = key === 'schedule' ? compareSchedule : compareNps;
    const items = sortByOrder(raw, sorter).map((x) => ({
      value: x.value,
      label: key === 'classRating' ? `CL ${x.value}` : key === 'schedule' ? `SCH ${x.value}` : String(x.value),
      count: x.count, available: x.count > 0,
    }));
    const label = key === 'classRating' ? 'Class' : key === 'pressureRating' ? 'Rating' : key === 'schedule' ? 'Schedule' : 'Material';
    return {
      filterKey: key, label, canToggleBranch: Boolean(rightDial?.paired && rightDial.activeRun && rightDial.branches.length > 1),
      mode: key, ...withAllItem(items, filters?.[key]),
    };
  }
  return { filterKey: null, label: 'Spec', canToggleBranch: false, mode: 'none', items: [{ value: '', label: 'ALL', count: allRows.length, available: true }], activeValue: '' };
}

export function buildQuickFilterChips(allRows = [], filters = {}) {
  const scoped = subtypeScopedRows(allRows, filters);
  const keys = [['End', 'endType'], ['Face', 'facing'], ['Std', 'standard']].filter(([, key]) => key !== 'facing' || isFacingApplicable(filters));
  return keys.map(([label, key]) => {
    const items = catalogFacet(scoped, filters, key);
    return items.length > 1 || filters[key] ? { label, key, active: filters[key] ?? '', items: sortByOrder(items, compareNps) } : null;
  }).filter(Boolean);
}

export function buildPrimaryReadout(row) {
  if (!row) return [];
  const prim = primaryDimensionFact(row);
  const wt = primaryWeightFact(row);
  const od = factFromPaths(row, ['odMm', 'flangeOdMm', 'outerDiaMm', 'dimensions.odMm', 'dimensions.flangeOdMm', 'dimensions.outerDiaMm', 'dimensions.largeEndOdMm']);
  const parts = [];
  if (od && od.sourceColumn !== 'SocketDia') parts.push({ label: 'OD', value: formatFact(od) });
  if (prim && (!od || prim.path !== od.path)) parts.push({ label: prim.label, value: formatFact(prim) });
  else if (!prim) parts.push({ label: 'Dim', value: 'Unavailable' });
  parts.push({ label: 'Wt', value: wt && wt.available !== false && wt.value != null ? formatFact(wt) : 'Unavailable' });
  parts.push({ label: 'Status', value: row.dataStatus ?? row.status ?? '—' });
  return parts;
}
