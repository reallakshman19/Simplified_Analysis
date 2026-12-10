// A blank in these ownership fields means clear, not inherit an old catalog claim.
export const ownershipFields=['catalogRowId','catalogWeightKey','massKg','massKgPerM'];
export const isOwnershipField=k=>ownershipFields.includes(k);
export const isOwnershipEdit=(k,v)=>isOwnershipField(k)&&v!==undefined;
const sourceBasis=new Set(['SOURCE_VALUE','ENRICHED_SOURCE','IMPORTED_UNVERIFIED']);
const massProvenance=['massBasis','massSource','massSourceRow','massWeightKey'];
const present=v=>v!==null&&v!==undefined&&v!=='';
export function applyComponentPropertyEdits(original={},patch={}){
 const meta={...original,...patch},id=Object.hasOwn(patch,'catalogRowId'),weight=Object.hasOwn(patch,'catalogWeightKey');
 const changedId=id&&patch.catalogRowId!==original.catalogRowId,changedWeight=weight&&patch.catalogWeightKey!==original.catalogWeightKey;
 if(changedId){
  delete meta.sectionSource;
  if(!weight)delete meta.catalogWeightKey;
  if(!present(patch.catalogRowId)){delete meta.catalogRowId;delete meta.catalogWeightKey;meta.useCatalogSection=false;}
 }
 if(weight&&!present(patch.catalogWeightKey))delete meta.catalogWeightKey;
 if((changedId||changedWeight)&&sourceBasis.has(original.massBasis)){
  for(const k of ['massKg','massKgPerM',...massProvenance])delete meta[k];
 }
 for(const k of ['massKg','massKgPerM'])if(Object.hasOwn(patch,k)){
  if(!present(patch[k])){delete meta[k];if(meta.massKg==null&&meta.massKgPerM==null)for(const key of massProvenance)delete meta[key];continue;}
  delete meta[k==='massKg'?'massKgPerM':'massKg'];
  meta[k]=patch[k];Object.assign(meta,{massBasis:'USER_OVERRIDE',massSource:null,massSourceRow:null,massWeightKey:null});
 }
 return meta;
}
// Normalize an edit once at the authoring boundary; other owner children cannot
// retain old overrides and silently compete with the new shared value.
export function componentPropertyPatch(geometry,overrides={},id,key,value){
 const s=geometry.segments?.find(x=>x.id===id);if(!s)return overrides;
 const next={...overrides[id]},owner=s.meta?.massOwnerId,mass=['massKg','massKgPerM'].includes(key);
 if(owner&&mass)next.massScope=next.massScope??s.meta.massScope??'OWNER';
 if(key==='catalogRowId')delete next.catalogWeightKey;
 if(key==='arc'||isOwnershipField(key)||present(value))next[key]=isOwnershipField(key)&&!present(value)?null:value;else delete next[key];
 if(mass&&present(value))next[key==='massKg'?'massKgPerM':'massKg']=null;
 const all={...overrides,[id]:next};
 const shared=owner&&s.meta?.massOwnerSpec&&['catalogRowId','catalogWeightKey','massKg','massKgPerM','massCenter','massCenterFraction','massCenterOffsetMm','inertiaKgMm2','rigidEndOffsetsMm'].includes(key)&&!(mass&&next.massScope==='CHILD');
 if(shared)for(const sibling of geometry.segments.filter(x=>x.id!==id&&x.meta?.massOwnerId===owner)){
  const o={...all[sibling.id]};if(mass&&(o.massScope??sibling.meta?.massScope)==='CHILD')continue;
  delete o[key];if(key==='catalogRowId')delete o.catalogWeightKey;
  if(mass&&present(value))delete o[key==='massKg'?'massKgPerM':'massKg'];all[sibling.id]=o;
 }
 return all;
}
