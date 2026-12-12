import {connectionIndex} from './connectionIndex.js';
import {multiSpanTransaction} from './multiSpanTransaction.js';
// Re-evaluate live geometry rather than using stale import diagnostic coordinates.
export function sourceSupportCandidates(state,nodeId){
 const n=state.nodes[nodeId],index=connectionIndex(state.segments);
 if(!n?.meta?.sourceSupportRecords?.length||index.byNode.get(nodeId)?.length)return [];
 const branch=n.meta.sourceBranchId;if(!branch)return [];
 const rows=[];
 for(const s of state.segments){
  const p=s.properties||{};if(p.sourceBranchId!==branch||p.type!=='PIPE'||p.componentLengthBasis)continue;
  const a=state.nodes[s.startNode]?.pos,b=state.nodes[s.endNode]?.pos;if(!a||!b)continue;
  const v=b.map((x,i)=>x-a[i]),w=n.pos.map((x,i)=>x-a[i]),l2=v.reduce((t,x)=>t+x*x,0);
  if(!(l2>0))continue;const fraction=w.reduce((t,x,i)=>t+x*v[i],0)/l2;
  if(!(fraction>0&&fraction<1))continue;
  const position=a.map((x,i)=>x+fraction*v[i]),distanceMm=Math.hypot(...position.map((x,i)=>x-n.pos[i]));
  rows.push({segmentId:s.id,position,fraction,distanceMm});
 }
 return rows.sort((a,b)=>a.distanceMm-b.distanceMm||a.segmentId.localeCompare(b.segmentId));
}
// Explicit selected pipe and owner-entered maximum displacement; no auto-attachment,
// no inferred restraint. Raw import evidence remains in sourceModel.
export function attachSourceSupport(state,nodeId,segmentId,maxDisplacementMm){
 if(!Number.isFinite(maxDisplacementMm)||maxDisplacementMm<0)return null;
 const candidate=sourceSupportCandidates(state,nodeId).find(c=>c.segmentId===segmentId);
 if(!candidate||candidate.distanceMm>maxDisplacementMm)return null;
 const n=state.nodes[nodeId],index=connectionIndex(state.segments),s=index.byId.get(segmentId),a=state.nodes[s.startNode].pos,b=state.nodes[s.endNode].pos;
 let id=segmentId+'-attached-support',i=1;while(index.byId.has(id))id=segmentId+'-attached-support-'+i++;
 const p={...s.properties,sourceParentSegmentId:s.properties.sourceParentSegmentId??s.id,sourceSplitRole:'USER_SUPPORT_ATTACHMENT'};
 const L=Math.hypot(...b.map((v,i)=>v-a[i]));
 const next={...n,pos:candidate.position,meta:{...n.meta,sourceSupportAttachment:{status:'USER_RECONCILED_PIPE_INTERIOR',sourceSegmentId:s.id,sourceFraction:candidate.fraction,originalPosition:[...n.pos],position:candidate.position,distanceMm:candidate.distanceMm,maximumDisplacementMm:maxDisplacementMm,previous:n.meta.sourceSupportAttachment??null}}};
 const tx=multiSpanTransaction(state,[{id:s.id,segments:[{...s,endNode:nodeId,length:L*candidate.fraction,properties:p},{...s,id,startNode:nodeId,length:L*(1-candidate.fraction),properties:p}]}],{[nodeId]:next});
 return tx?{...tx,selectedNodeId:nodeId}:null;
}
