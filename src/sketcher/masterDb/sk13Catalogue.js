// Only the pinned public-export inventory, no raw source or unlisted row payloads.
import {numericNps} from './normalizedFlangeLookup.js';
import manifest from './data/sk13/manifest.json' with {type:'json'};
import {weldNeckEnvelope} from './weldNeckEnvelope.js';
export const SK13_FAMILIES=Object.keys(manifest.supplementFiles);
export const SK13_REFERENCE_ONLY_FAMILIES=['FLANGE_SO','OLET_SOCKOLET','OLET_THREDOLET','OLET_ELBOLET'];
export const sk13CatalogueManifest=manifest;
const s=v=>String(v??'').trim().toUpperCase();
export function sk13Key(q){
 const n=numericNps(q.nps),t=q.componentType;if(!(n>0)||!t)return null;
 if(/^(FLANGE|VALVE)_/.test(t))return Number(q.rating)>0&&s(q.facing)?[t,n,String(Number(q.rating)),s(q.facing)]:null;
 return s(q.schedule)?[t,n,s(q.schedule)]:null;
}
export function sk13Conflict(q){
 const k=sk13Key(q);return k?manifest.holds.find(r=>JSON.stringify(r.key)===JSON.stringify(k))??null:null;
}
export function resolveSk13Rows(q,rows){
 const key=sk13Key(q);if(!key||sk13Conflict(q))return null;
 const hits=rows.filter(r=>JSON.stringify(r.key)===JSON.stringify(key));
 if(hits.length!==1)return null;
 const r=hits[0],p=r.provenance[0],type=q.componentType;
 if(!p||!manifest.publicInputs[p.path]||manifest.publicInputs[p.path].sha256!==p.sha256||!['READY','PARTIAL'].includes(r.status))return null;
 const row={id:r.id,componentType:type,nps:key[1],dn:r.dn,dataStatus:r.status,upstreamCommit:manifest.referenceCommit,upstreamPath:p.path,upstreamSha256:p.sha256,sourceRow:p.row,sourceDataset:p.dataset,sourceFieldBasis:r.dimensions,sourceProvenance:r.provenance,
  sk13GeometryOnly:r.geometry===true,referenceOnly:r.geometry!==true};
 for(const [k,v] of Object.entries(r.dimensions))if(Array.isArray(v)&&['SOURCE_VALUE','DERIVED_VALUE'].includes(v[1])&&Number.isFinite(v[0]))row[k]=v[0];
 if(type.startsWith('FLANGE_')){
  const raw={id:r.id,subtype:type.slice(7),dn:r.dn,nps:key[1],classRating:key[2],facing:key[3],valueBasis:{}};
  for(const [k,v] of Object.entries(r.dimensions))if(Array.isArray(v)&&Number.isFinite(row[k])){raw[v[2]]=v[0];raw.valueBasis[v[2]]=v[1];}
  row.rawCatalogueRow=raw;
  const env=weldNeckEnvelope(raw);if(env)row.weldNeckEnvelope=env;
 }
 return {query:{...q,nps:key[1]},row,source:p.source+' row '+p.row+' @ '+manifest.referenceCommit.slice(0,8)};
}
const cache=new Map();
export async function lookupSk13Catalogue(q){
 const type=q.componentType;if(!SK13_FAMILIES.includes(type)||sk13Conflict(q))return null;
 if(!cache.has(type)){
  const modules=import.meta.glob('./data/sk13/*.json');
  const promise=modules['./data/sk13/'+manifest.supplementFiles[type].file]().then(m=>m.default);
  cache.set(type,promise);promise.catch(()=>cache.delete(type));
 }
 return resolveSk13Rows(q,await cache.get(type));
}
