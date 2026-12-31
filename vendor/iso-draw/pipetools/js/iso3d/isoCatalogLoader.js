/** Read-only PipeSpec DB loader scoped for 3D Iso Draw element selection (zero solver link). */

import { loadComponentRows } from '../loaders/componentLoader.js';
import { currentIsoPlacement, defaultIsoCatalogFilters, isoCatalogContext, isoCatalogTarget, isoRowsForContext } from './isoCatalogContext.js';

const TYPE_TO_DB_FAMILY = Object.freeze({
  PIPE: 'PIPE',
  ELBOW: 'FITTING',
  TEE: 'FITTING',
  CAP: 'FITTING',
  OLET: 'OLET',
  REDUCER: 'REDUCER',
  VALVE: 'VALVE',
  FLANGE: 'FLANGE',
  GASKET: 'GASKET',
});

export function dbFamilyForIsoType(type) {
  return TYPE_TO_DB_FAMILY[String(type ?? 'PIPE').toUpperCase()] ?? 'PIPE';
}

const caches = new WeakMap();
const requestIds = new WeakMap();
const cacheFor = index => { if (!caches.has(index)) caches.set(index,new Map()); return caches.get(index); };

async function fetchFamily(family, dbIndex, root = '..') {
  if (!dbIndex) return { rows: [], issues: [{ message: 'DB Index not loaded yet.' }] };
  const familyCache=cacheFor(dbIndex);
  if (familyCache.has(family)) return familyCache.get(family);
  const res = await loadComponentRows(family, { root, dbIndex });
  if (!res.issues?.length && res.rows?.length) familyCache.set(family, res);
  return res;
}

/** Load matching PipeSpec DB rows (+ PIPE table + SUPPORT rows) for the selected iso element. */
export async function ensureIsoCatalogForSegment(state, segmentType, rerender) {
  const iso = state.iso3d;
  const type = currentIsoPlacement(iso)?.type ?? segmentType;
  const family = dbFamilyForIsoType(type);
  const dbIndex = state.dbIndex;
  if (!dbIndex) return;
  const familyCache = cacheFor(dbIndex);
  const request = (requestIds.get(state) ?? 0) + 1;
  requestIds.set(state, request);
  const { selectedSegmentId, selectedNodeId, segments, nodes } = iso.doc;
  const context = { ...isoCatalogContext(iso, isoCatalogTarget(iso)), type };
  const finish = (target, pipe, support) => {
    const current = state.iso3d;
    const rows = isoRowsForContext(target.rows ?? [], context), pipeRows = pipe.rows ?? [];
    state.iso3d = {
      ...current,
      catalog: {
        ...current.catalog, family, type, contextKey: context.key, loading: false, rows, pipeRows,
        supportRows: support.rows ?? [], issues: target.issues ?? [],
        filters: defaultIsoCatalogFilters(context, current.fittingPreferences, family, rows, pipeRows),
      },
    };
    rerender();
  };
  const pipeCached = iso.catalog.pipeRows?.length ? { rows: iso.catalog.pipeRows } : familyCache.get('PIPE');
  const supportCached = iso.catalog.supportRows?.length ? { rows: iso.catalog.supportRows } : familyCache.get('SUPPORT');
  const targetCached = familyCache.get(family);
  if (targetCached && pipeCached && supportCached) {
    finish(targetCached, pipeCached, supportCached);
    return;
  }
  state.iso3d = { ...iso, catalog: { ...iso.catalog, family, type, contextKey: context.key, loading: true, rows: [], filters: { component: family } } };
  rerender();
  const result = await Promise.all([
    targetCached ?? fetchFamily(family, dbIndex), pipeCached ?? fetchFamily('PIPE', dbIndex), supportCached ?? fetchFamily('SUPPORT', dbIndex),
  ]);
  if (requestIds.get(state) !== request) return;
  const latest = state.iso3d;
  if (state.dbIndex !== dbIndex || latest.doc.selectedSegmentId !== selectedSegmentId || latest.doc.selectedNodeId !== selectedNodeId
    || latest.doc.segments !== segments || latest.doc.nodes !== nodes || latest.catalog.contextKey !== context.key) {
    state.iso3d = { ...latest, catalog: { ...latest.catalog, loading: false, family: null } };
    rerender();
    return;
  }
  finish(...result);
}
