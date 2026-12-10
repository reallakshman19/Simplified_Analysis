import {isOwnershipEdit} from './componentPropertyEdits.js';
// A computational child is not a new physical source component.
const ownerFields=['massOwnerId','massOwnerSpec','sourceSection','sourceInterval','sourceStartNodeId','sourceEndNodeId','sourceAnchorIds','sourceSegmentId','physicalLengthMm'];
const massFields=['catalogRowId','catalogWeightKey','useCatalogSection','sectionSource','massKg','massKgPerM','massScope','massBasis','massSource','massSourceRow','massWeightKey','massCenter','massCenterFraction','massCenterOffsetMm','inertiaKgMm2','rigidEndOffsetsMm'];
export const ownerInputKeys=['catalogRowId','catalogWeightKey','massKg','massKgPerM','massCenter','massCenterFraction','massCenterOffsetMm','inertiaKgMm2','rigidEndOffsetsMm'];
const own=s=>s.meta?.massOwnerId,sourceOwned=s=>Boolean(own(s)||s.meta?.sourceInterval||s.meta?.sourceSection);
const incident=(s,id)=>s.startNodeId===id||s.endNodeId===id;
export function affectedPhysicalMembers(before,action){
 const {kind,id,key}=action,coordinate=kind==='moveNode'||kind==='node'&&['x','y','z'].includes(key),memberChange=kind==='removeMember'||kind==='member'&&['startNodeId','endNodeId','type','diameter','thickness','material'].includes(key);
 const touched=(before.segments??[]).filter(s=>(coordinate||kind==='removeNode')&&incident(s,id)||memberChange&&s.id===id),owners=new Set(touched.filter(sourceOwned).map(own).filter(Boolean)),direct=new Set(touched.map(s=>s.id));
 return {direct,detached:new Set((before.segments??[]).filter(s=>sourceOwned(s)&&(direct.has(s.id)||owners.has(own(s)))).map(s=>s.id)),coordinate};
}
export function detachChangedOwners(before,after,action){
 const {direct,detached,coordinate}=affectedPhysicalMembers(before,action),warnings=[...(after.warnings??[])],priorById=new Map((before.segments??[]).map(s=>[s.id,s]));
 const segments=(after.segments??[]).map(s=>{
  if(!direct.has(s.id)&&!detached.has(s.id))return s;
  const meta={...s.meta},source=priorById.get(s.id)?.meta??{};
  if(detached.has(s.id)){
   meta.detachedOwner={id:source.massOwnerId??null,sourceSegmentId:source.sourceSegmentId??null,sourceInterval:source.sourceInterval??null,previousMassBasis:source.massOwnerSpec??null};
   for(const k of [...ownerFields,...massFields])delete meta[k];
   if(source.massBasis==='USER_OVERRIDE'&&!source.massOwnerSpec&&!direct.has(s.id))for(const k of ['massKg','massKgPerM','massBasis'])if(source[k]!=null)meta[k]=source[k];
   warnings.push(s.id+': imported physical ownership detached after route edit; reassign component mass/COG and catalog where applicable.');
  }
  if(direct.has(s.id)&&(coordinate||['startNodeId','endNodeId'].includes(action.key))){
   if(meta.arc){delete meta.arc;delete meta.bendFactors;delete meta.bendFactorMethod;warnings.push(s.id+': prior arc no longer fits edited endpoints; straight chord retained until arc is redefined.');}
   delete meta.physicalLengthMm;
  }
  return {...s,meta};
 });
 return {...after,segments,warnings:[...new Set(warnings)]};
}
export function sharedOwnerPatches(geometry,overrides={}){
 const groups=new Map(),patches=new Map(),warnings=[];
 for(const s of geometry.segments??[])if(s.meta?.massOwnerSpec&&own(s)){const k=own(s);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(s);}
 for(const [id,group] of groups){
  const patch={};let conflict=false;
  for(const k of ownerInputKeys){const values=group.map(s=>['massKg','massKgPerM'].includes(k)&&(overrides[s.id]?.massScope??s.meta?.massScope)==='CHILD'?undefined:overrides[s.id]?.[k]).filter(v=>isOwnershipEdit(k,v)||v!=null&&v!==''),unique=[...new Set(values.map(v=>JSON.stringify(v)))];if(unique.length>1){conflict=true;warnings.push(id+': conflicting owner '+k+' edits; existing source basis retained.');}else if(values.length)patch[k]=values[0];}
  if(patch.massKg!=null&&patch.massKgPerM!=null){conflict=true;warnings.push(id+': conflicting total and rate inputs; prior basis retained.');}
  for(const s of group)patches.set(s.id,{patch:conflict?{}:patch,conflict});
 }
 return {patches,warnings};
}
