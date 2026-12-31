import { buildComponentUrls, getComponentEntry } from './catalogLoader.js';
import { readCache, writeCache, invalidateCache } from './cacheStore.js';
import { loadedRows, emptyRows, makeIssue } from './resultState.js';
import { normalizeRows } from './rowNormalizer.js';
import { canonicalCatalogRows,catalogIdentityConflicts } from '../../../src/db/runtimeCatalog.js';

const pending=new Map(),authority=new Map();
export async function loadComponentRows(component, options = {}) {
  const root = options.root ?? '..';
  const dbIndex = options.dbIndex ?? null;
  const entry = getComponentEntry(component, dbIndex);
  if (!entry) return emptyRows(makeIssue('UNKNOWN_COMPONENT', `Unknown component ${component}`));

  const urls = buildComponentUrls(root, entry.key, dbIndex);
  const cacheKey = urls.join('|');
  if(pending.has(cacheKey)&&!options.forceRefresh)return pending.get(cacheKey);
  // A refresh that returns partial/error data must never resurrect an older completed cache.
  if(options.forceRefresh)invalidateCache(cacheKey);
  const cached = options.forceRefresh?null:readCache(cacheKey);
  if (cached) return cached;
  const token={};authority.set(cacheKey,token);const task=loadRows(urls,entry,cacheKey,token,options.forceRefresh===true);pending.set(cacheKey,task);
  try{return await task;}finally{if(pending.get(cacheKey)===task)pending.delete(cacheKey);}
}
async function loadRows(urls,entry,cacheKey,token,refresh){
  try {
    const loaded = await Promise.all(urls.map(async url => {
      try { return await fetchPayload(url,refresh); }
      catch (cause) { return { url, issue: makeIssue('LOAD_EXCEPTION', cause.message, { url }) }; }
    }));
    const available = loaded.filter(item => !item.issue);
    const issues = loaded.filter(item => item.issue).map(item => item.issue);
    const raw=available.flatMap(item=>item.rows),identityConflicts=catalogIdentityConflicts(raw),byId=new Map(identityConflicts.map(x=>[x.id,x]));
    const rows=normalizeRows(canonicalCatalogRows(raw)).map(row=>byId.has(row.id)?{...row,catalogIdentityConflict:byId.get(row.id)}:row);
    const metadata = { identityConflicts,sources: available.map(item => item.url), sourceCount: available.length, expectedSourceCount: urls.length,
      unavailableSources: loaded.filter(item => item.issue).map(item => item.url), catalogSource: entry.source ?? 'fallback-catalog' };
    // Preserve usable records; do not cache incomplete catalogs or hide missing precedence sources.
    if (issues.length) return { rows, metadata, issues };
    const result=loadedRows(rows,metadata);
    // Only latest in-flight authority may replace a completed cache.
    if(authority.get(cacheKey)===token)return writeCache(cacheKey,result);
    return result;
  } catch (cause) {
    return emptyRows(makeIssue('LOAD_EXCEPTION', cause.message, { urls }));
  }
}

async function fetchPayload(url,refresh) {
  const response = await fetch(url,refresh?{cache:'reload'}:undefined);
  if (!response.ok) return { url, issue: makeIssue('LOAD_FAILED', `HTTP ${response.status}`, { url }) };
  const payload = await response.json();
  if (!Array.isArray(payload?.rows)) return { url, issue: makeIssue('INVALID_PACK', 'Catalog rows array unavailable', { url }) };
  return { url, rows: payload.rows, metadata: payload.metadata ?? payload.summary ?? {} };
}

