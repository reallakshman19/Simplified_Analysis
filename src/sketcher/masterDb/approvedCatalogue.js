import {numericNps} from './normalizedFlangeLookup.js';
import manifest from './data/extended/manifest.json' with {type:'json'};
export const APPROVED_FAMILIES=Object.keys(manifest.families).filter(k=>k!=='REDUCER_UNKNOWN');
export {manifest as approvedCatalogueManifest};
const text=v=>String(v??'').trim().toUpperCase();
const schedule=(v,type)=>type==='OLET_WELDOLET'?text(v).replace(/^SCH/,''):text(v);
const nps=(a,b)=>Number.isFinite(numericNps(a))&&numericNps(a)===numericNps(b);
export function unpackApproved(rows){return rows.flatMap(batch=>batch.rows.map(r=>({...Object.fromEntries(batch.columns.map((c,i)=>[c,r[i]])),type:batch.family})));}
export function resolveApprovedRows(query,rows){
 const type=query.componentType;
 if(!APPROVED_FAMILIES.includes(type)||!(numericNps(query.nps)>0))return null;
 const valve=type.startsWith('VALVE_'),two=type==='TEE_REDUCING'||type.startsWith('REDUCER_');
 if(valve&&(!(Number(query.rating)>0)||!text(query.facing)))return null;
 if(!valve&&!text(query.schedule)||two&&!(numericNps(query.branchNps)>0))return null;
 if(type.startsWith('REDUCER_')&&numericNps(query.nps)<=numericNps(query.branchNps))return null;
 const matches=rows.filter(r=>r.type===type&&nps(r.nps,query.nps)&&['READY','PARTIAL'].includes(r.status)&&
  (valve?text(r.rating)===text(query.rating)&&text(r.facing)===text(query.facing):schedule(r.schedule,type)===schedule(query.schedule,type))&&
  (!two||nps(r.branchNps,query.branchNps)&&(!type.startsWith('REDUCER_')||text(r.smallSchedule)===text(query.branchSchedule??query.schedule))));
 if(matches.length!==1)return null;
 const r=matches[0],row={id:r.id,nps:numericNps(r.nps),dn:r.dn,branchNps:r.branchNps==null?null:numericNps(r.branchNps),schedule:r.schedule,smallSchedule:r.smallSchedule,componentType:r.type,dataStatus:r.status,upstreamCommit:manifest.referenceCommit,upstreamPath:'data/normalized/'+r.fn,upstreamSha256:manifest.inputs[r.fn].sha256,sourceFieldBasis:r.dims,sourceRow:r.row,sourceDataset:r.version,rawCatalogueRow:r};
 for(const [key,entry] of Object.entries(r.dims)){if(Number.isFinite(entry[0]))row[key]=entry[0];}
 if(type.startsWith('REDUCER_'))row.largeEndOd_mm=row.od_mm;
 return {query:{...query,nps:numericNps(query.nps),...(two?{branchNps:numericNps(query.branchNps)}:{})},row,source:r.source+' row '+r.row+' @ '+manifest.referenceCommit.slice(0,8)};
}
const cache=new Map();
export async function lookupApprovedCatalogue(query){
 if(!APPROVED_FAMILIES.includes(query.componentType))return null;
 const family=query.componentType;
 if(!cache.has(family)){
   const modules=import.meta.glob('./data/extended/*.json');
   const promise=Promise.all(manifest.families[family].chunks.map(c=>modules['./data/extended/'+c.file]().then(m=>m.default))).then(unpackApproved);
   cache.set(family,promise);promise.catch(()=>cache.delete(family));
 }
 return resolveApprovedRows(query,await cache.get(family));
}
