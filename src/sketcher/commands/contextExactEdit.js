import {exactRouteTarget,stationWitness,commitStation} from './routeStation.js';
import {resizeStraightPipe} from './resizeStraightPipe.js';
import {moveNodeToPosition} from './moveNodeToPosition.js';
import {previewOffsetReroute} from './offsetReroute.js';
import {commitTransform} from './transformPreview.js';
import {connectionIndex,rigidSpan} from './connectionIndex.js';

const num=x=>typeof x==='string'&&x.trim()&&Number.isFinite(Number(x))?Number(x):null;
export function contextEditReceipt(s,kind,id){
 if(s.interactionMode==='view'||s.activeTool!=='select')return null;
 const node=kind==='move';
 if(node?s.selectedNodeId!==id||!s.nodes[id]:s.selectedSegmentId!==id||!connectionIndex(s.segments).byId.has(id)||rigidSpan(connectionIndex(s.segments).byId.get(id)))return null;
 return {kind,id,nodes:s.nodes,segments:s.segments,revision:s.modelRevision,epoch:s.interactionEpoch};
}
export function currentContextEdit(s,r){
 return !!r&&s.nodes===r.nodes&&s.segments===r.segments&&s.modelRevision===r.revision&&s.interactionEpoch===r.epoch&&!!contextEditReceipt(s,r.kind,r.id);
}
export function previewContextExact(s,r,fields){
 if(!currentContextEdit(s,r))return null;
 if(r.kind==='split'){
  const d=num(fields.distance);return d===null?null:stationWitness(s,r.id,{distanceMm:d,datum:fields.datum});
 }
 if(r.kind==='reroute'){
  const [offset,lead,tail]=[fields.offset,fields.lead,fields.tail].map(num);
  return [offset,lead,tail].includes(null)?null:previewOffsetReroute(s,{segmentId:r.id,axis:fields.axis,offset,lead,tail});
 }
 return null;
}
export function applyContextExact(s,r,fields,preview=null){
 if(!currentContextEdit(s,r))return null;
 if(r.kind==='move'){
  const p=exactRouteTarget({text:fields.xyz,inputMode:'xyz',units:'mm'});
  const tx=p&&moveNodeToPosition(s,r.id,p);
  return tx?{next:tx.next,supportIds:tx.supportIds,affected:tx.affected}:null;
 }
 if(r.kind==='resize'){
  const length=num(fields.length);
  const tx=length===null?null:resizeStraightPipe(s,r.id,fields.fixed,length);
  return tx?{next:tx.next,supportIds:tx.supportIds,affected:tx.affected}:null;
 }
 // Review receipts bind to the exact staged fields, not merely the same geometry.
 if(r.kind==='split'){
  const fresh=previewContextExact(s,r,fields);
  if(!fresh||!preview||preview.id!==fresh.id||preview.distanceMm!==fresh.distanceMm)return null;
  const next=commitStation(s,preview);return next?{next,supportIds:[],affected:1}:null;
 }
 if(r.kind==='reroute'){
  const fresh=previewContextExact(s,r,fields);
  if(!fresh||!preview||JSON.stringify(fresh.command)!==JSON.stringify(preview.command))return null;
  const next=commitTransform(s,preview);return next?{next,supportIds:[],affected:4}:null;
 }
 return null;
}
// A real click must not produce a floating-point node movement or undo entry.
export function movedBeyondClick(origin,event,threshold=3){
 return Number.isFinite(origin?.[0])&&Number.isFinite(origin?.[1])&&Number.isFinite(event?.clientX)&&Number.isFinite(event?.clientY)&&Math.hypot(event.clientX-origin[0],event.clientY-origin[1])>=threshold;
}
