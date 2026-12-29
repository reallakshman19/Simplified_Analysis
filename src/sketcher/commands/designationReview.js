// ISO04A: source-inspired reviewed downstream designation edits. Physical IDs,
// geometry, source raw evidence and catalogue-owned rating are never changed.
import {multiSpanTransaction} from './multiSpanTransaction.js';
const type=m=>String(m.properties?.type??m.type??'').toUpperCase();
const plain=v=>String(v??'').trim(),valid=v=>v.length<=100&&!/[\x00-\x1f\x7f]/.test(v);
const line=m=>plain(m.properties?.lineId??m.properties?.lineName??m.properties?.lineClass?.lineId??m.properties?.pipelineRef??m.properties?.sourceBranchId);
const rating=m=>plain(m.properties?.lineClass?.ratingClass??m.properties?.ratingClass??m.properties?.rating??m.properties?.catalogueQuery?.ratingClass);
const own=m=>m.sourceComponentUid??m.properties?.sourceComponentUid??m.properties?.sourceRecordId??m.properties?.catalogueGroupId??m.id;
const lock=(m,k)=>m.manualLock===true||m.properties?.manualLock===true||m.properties?.locked===true||m.properties?.manualLocks?.[k]===true||m.properties?.lockedFields?.includes?.(k);
const rated=m=>['PIPE','TUBE','RIGID'].includes(type(m))&&!m.properties?.catalogueQuery&&!m.properties?.catalogueRecord&&!m.properties?.masterDbRowId;
const fail=reason=>({ok:false,reason});
function targetGroups(s,id,cascade){
 const byId=new Map(),groups=new Map(),outgoing=new Map();
 for(const m of s.segments){
  if(byId.has(m.id))throw Error('Duplicate member identity.');byId.set(m.id,m);
  const k=own(m);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(m);
  if(!outgoing.has(m.startNode))outgoing.set(m.startNode,[]);outgoing.get(m.startNode).push(m);
 }
 const source=byId.get(id);if(!source)throw Error('Select an existing member.');
 const todo=[{m:source,direct:true}],seen=new Set(),members=[],skipped=[],sourceLine=line(source);
 for(let i=0;i<todo.length;i++){
  const {m,direct}=todo[i],k=own(m);if(seen.has(k))continue;seen.add(k);
  const group=groups.get(k);
  if(!direct&&group.some(x=>line(x)&&line(x)!==sourceLine||lock(x,'lineId')||lock(x,'ratingClass'))){
   skipped.push(...group.map(x=>({id:x.id,reason:'Downstream line boundary or locked physical owner'})));continue;
  }
  members.push(...group);
  if(cascade)for(const x of group)for(const n of outgoing.get(x.endNode)??[])todo.push({m:n,direct:false});
 }
 return {source,members,skipped};
}
export function previewDesignations(s,{id,values,cascade=false}){
 if(s.interactionMode!=='edit'||!values||!Object.keys(values).length||Object.keys(values).some(k=>!['lineId','ratingClass'].includes(k)))return fail('Choose explicit designation fields in Edit mode.');
 const setLine=Object.hasOwn(values,'lineId'),setRating=Object.hasOwn(values,'ratingClass'),l=plain(values.lineId),raw=plain(values.ratingClass),r=raw.match(/^(?:CL(?:ASS)?\s*)?#?\s*([1-9]\d{0,5})#?$/i)?.[1]??(raw===''?'':null);
 if(setLine&&!valid(l)||setRating&&r===null)return fail('Use a valid line name (up to 100 characters) and explicit numeric Class.');
 let grouped;try{grouped=targetGroups(s,id,cascade);}catch(e){return fail(e.message);}
 if(setRating&&!rated(grouped.source))return fail('Catalogue-rated fittings cannot be reassigned a rating. Use the exact catalogue.');
 // Direct owner is atomic; downstream boundaries stop cascade without guessing.
 const direct=grouped.members.filter(m=>own(m)===own(grouped.source));
 if(direct.some(m=>setLine&&lock(m,'lineId')||setRating&&lock(m,'ratingClass')))return fail('A selected physical owner is locked.');
 const changes=[],edits=[],skipped=[...grouped.skipped];
 for(const m of grouped.members){
  const p=m.properties??{},patch={...p},before={lineId:line(m),ratingClass:rating(m)};
  if(setLine&&l!==before.lineId){
   if(lock(m,'lineId')){skipped.push({id:m.id,reason:'Line lock'});continue;}
   patch.lineId=l;patch.lineName=l;patch.lineClass={...p.lineClass,lineId:l};patch.designationBasis='REVIEWED_WORKING_OVERRIDE';
  }
  if(setRating&&r!==before.ratingClass){
   if(!rated(m)||lock(m,'ratingClass')){skipped.push({id:m.id,reason:'Catalogue rating or explicit lock retained'});}
   else{patch.ratingClass=r;patch.rating=r;patch.lineClass={...patch.lineClass,ratingClass:r};patch.designationBasis='REVIEWED_WORKING_OVERRIDE';}
  }
  const after={lineId:line({...m,properties:patch}),ratingClass:rating({...m,properties:patch})};
  if(JSON.stringify(before)===JSON.stringify(after))continue;
  changes.push({id:m.id,before,after,owner:own(m)});edits.push({id:m.id,segments:[{...m,properties:patch}]});
 }
 if(!changes.length)return fail('No eligible working designation changes.');
 return {ok:true,request:{id,values:structuredClone(values),cascade},changes,skipped,edits,nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel,revision:s.modelRevision,epoch:s.interactionEpoch};
}
export function commitDesignations(s,p){
 if(!p?.ok||s.interactionMode!=='edit'||p.nodes!==s.nodes||p.segments!==s.segments||p.sourceModel!==s.sourceModel||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch)return null;
 const q=previewDesignations(s,p.request);if(!q.ok||JSON.stringify(q.changes)!==JSON.stringify(p.changes))return null;
 return multiSpanTransaction(s,q.edits,{});
}
export function previewNodeName(s,id,raw){
 const n=s.nodes[id],name=plain(raw);
 if(!n||s.interactionMode!=='edit'||!valid(name)||n.manualLock||n.meta?.manualLock)return fail('A valid unlocked node in Edit mode is required.');
 if(name===(n.meta?.nodeName??''))return fail('No name change.');
 return {ok:true,id,name,before:n.meta?.nodeName??'',nodes:s.nodes,segments:s.segments,revision:s.modelRevision,epoch:s.interactionEpoch};
}
export function commitNodeName(s,p){
 if(!p?.ok||s.interactionMode!=='edit'||p.nodes!==s.nodes||p.segments!==s.segments||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch)return null;
 const q=previewNodeName(s,p.id,p.name);if(!q.ok||q.before!==p.before)return null;
 const n=s.nodes[p.id];return multiSpanTransaction(s,[],{[p.id]:{...n,meta:{...n.meta,nodeName:p.name}}});
}
