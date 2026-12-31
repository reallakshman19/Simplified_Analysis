/** Lazy, code-sharded material loader; only model-used records cross the worker boundary. */
import { ISO_MATERIAL_CODES, ISO_MATERIAL_REVISION, ISO_DEFAULT_MATERIAL_CODE, isoMaterialCode,
  isoHasDeclaredMaterial, validateIsoMaterialPack, isoMaterialInputs, isoMaterialChoice, matchIsoMaterial } from '../../../src/iso3d/isoMaterialLibrary.js';

const requests=new Map(), loaded=Object.create(null), failures=new Set();
let generation=0;
function loadCode(code) {
  if (!ISO_MATERIAL_CODES.includes(code)) return;
  if (requests.has(code)) return requests.get(code);
  const url=new URL('../../data/iso-materials/v1/code-'+code+'.json',import.meta.url);
  url.searchParams.set('rev',ISO_MATERIAL_REVISION);
  const promise=fetch(url).then(res=>{
    if (!res.ok) throw Error('Library fetch '+res.status);
    return res.json();
  }).then(pack=>{loaded[code]=validateIsoMaterialPack(pack,code);generation++;return pack;})
    .catch(()=>{failures.add(code);generation++;return null;});
  requests.set(code,promise);
  return promise;
}
export const defaultIsoMaterialCode=iso=>iso.solverConfig?.materialDataCode??ISO_DEFAULT_MATERIAL_CODE;
const editableMaterial=iso=>iso.tableEditDraft?.field==='material' ||
  iso.activeDrawer==='process';
const needed=iso=>[...new Set([
  ...(iso.doc.segments??[]).filter(isoHasDeclaredMaterial).map(seg=>isoMaterialCode(seg,defaultIsoMaterialCode(iso))),
  ...(editableMaterial(iso)&&iso.doc.selectedSegmentId?[isoMaterialCode(iso.doc.segments.find(s=>s.id===iso.doc.selectedSegmentId)??{},defaultIsoMaterialCode(iso))]:[]),
  ...(iso.activeDrawer==='spec'&&iso.doc.segments?.length?[defaultIsoMaterialCode(iso)]:[]),
])];
export function isoMaterialChoices(iso,seg,code=isoMaterialCode(seg,defaultIsoMaterialCode(iso))) {
  const rows=loaded[code]?.materials??[];
  return [...new Set(rows.map(row=>isoMaterialChoice(row,code)))];
}
export const isoMaterialPackStatus=code=>loaded[code]?'READY':failures.has(code)?'FAILED':'LOADING';
export const matchLoadedIsoMaterial=(code,seg)=>matchIsoMaterial(loaded[code],seg);
export function selectedIsoMaterialChoice(iso,seg) {
  const code=isoMaterialCode(seg,defaultIsoMaterialCode(iso)),match=matchIsoMaterial(loaded[code],seg);
  return match.status==='MAPPED'?isoMaterialChoice(match.record,code):seg.material??'';
}
export function ensureIsoMaterialCodes(state,rerender) {
  const iso=state.iso3d;
  for (const code of needed(iso)) {
    if (!ISO_MATERIAL_CODES.includes(code) || requests.has(code)) continue;
    void loadCode(code).then(()=>{if(state.activeModule==='3D Iso Draw')rerender();});
  }
}
export function isoMaterialLoading(iso) {
  return typeof window!=='undefined' && needed(iso).some(code=>ISO_MATERIAL_CODES.includes(code)&&!loaded[code]&&!failures.has(code));
}
export function retryIsoMaterialCodes(state,rerender) {
  for(const code of needed(state.iso3d)) if(failures.delete(code))requests.delete(code);
  ensureIsoMaterialCodes(state,rerender);rerender();
}
let cached;
export function isoMaterialSnapshot(iso) {
  const code=defaultIsoMaterialCode(iso), doc=iso.doc;
  if(cached?.segments===doc.segments&&cached?.cases===doc.caseInputs&&cached.code===code&&cached.generation===generation)return cached.result;
  const result=isoMaterialInputs(doc,loaded,code);
  cached={segments:doc.segments,cases:doc.caseInputs,code,generation,result};
  return result;
}
export function isoMaterialSolverConfig(iso) {
  if(typeof window==='undefined')return iso.solverConfig??{};
  const data=isoMaterialSnapshot(iso);
  return {...iso.solverConfig,bundledMaterialRegistry:data.registry,bundledMaterialAssignments:data.assignments,bundledMaterialIssues:data.issues};
}
