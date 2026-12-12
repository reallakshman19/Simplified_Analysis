import {connectionIndex} from './connectionIndex.js';
import {multiSpanTransaction} from './multiSpanTransaction.js';
const branchOf=s=>s.properties?.sourceBranchId??s.sourceBranchId;
const key=l=>JSON.stringify([l.branchId,l.field,l.reference]);
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
// Reconciliation is derived from live graph evidence, not a changed raw import.
export function referenceReviewIndex(nodes,segments){
 const byNode=connectionIndex(segments).byNode,out=new Map();
 for(const [id,n] of Object.entries(nodes))for(const evidence of n.meta?.userReferenceConnections||[]){
  const adjacent=byNode.get(id)||[];
  if(adjacent.some(s=>branchOf(s)===evidence.branchId)&&adjacent.some(s=>branchOf(s)===evidence.targetBranchId))out.set(evidence.key,{...evidence,liveNodeId:id});
 }
 return out;
}
export const referenceEvidence=(index,link)=>index.get(key(link));
// Only an explicit referenced branch/record and live candidate port are
// eligible. Missing source ports and ambiguous refs remain unresolved.
export function referencePortChoices(state,link){
 const index=connectionIndex(state.segments),sourceId=link.canonicalSourceNode??link.sourceNode,source=state.nodes[sourceId];
 if(link.status==='exact'||!source||!link.targetBranchId||link.referenceCandidateCount!==1)return [];
 const sourceSpans=index.byNode.get(sourceId)||[];
 if(sourceSpans.length!==1||branchOf(sourceSpans[0])!==link.branchId)return [];
 const sourceSpan=sourceSpans[0],p=sourceSpan.properties||{};
 if((p.type??sourceSpan.type)!=='PIPE'||p.componentLengthBasis||source.type!=='free'||source.support||source.supportType&&source.supportType!=='free'||Object.values(source.restraint||{}).some(Boolean)||source.meta?.sourceSupportRecords?.length)return [];
 const allowed=new Set([link.canonicalTargetNode??link.targetNode,...(link.nearestReferencedPorts||[]).map(p=>p.canonicalId??p.id)].filter(Boolean));
 return [...allowed].filter(id=>id!==sourceId&&state.nodes[id]&&(index.byNode.get(id)||[]).some(s=>branchOf(s)===link.targetBranchId)&&!sourceSpans.some(s=>s.startNode===id||s.endNode===id)).map(id=>({sourceId,targetId:id,distanceMm:distance(source.pos,state.nodes[id].pos)})).sort((a,b)=>a.distanceMm-b.distanceMm||a.targetId.localeCompare(b.targetId));
}
export function reconcileReferencePort(state,link,targetId,limit,reason){
 if(!Number.isFinite(limit)||limit<0||typeof reason!=='string'||!reason.trim())return null;
 const live=(state.sourceModel?.links||[]).find(l=>key(l)===key(link));
 if(!live||referenceEvidence(referenceReviewIndex(state.nodes,state.segments),live))return null;
 const c=referencePortChoices(state,live).find(x=>x.targetId===targetId);
 if(!c||c.distanceMm>limit)return null;
 const source=state.nodes[c.sourceId],target=state.nodes[targetId],s=connectionIndex(state.segments).byNode.get(c.sourceId)[0];
 const other=s.startNode===c.sourceId?s.endNode:s.startNode,L=distance(state.nodes[other].pos,target.pos);if(!(L>0))return null;
 const evidence={key:key(live),branchId:live.branchId,targetBranchId:live.targetBranchId,field:live.field,reference:live.reference,originalSourceNodeId:c.sourceId,targetNodeId:targetId,originalSource:structuredClone(source),originalTargetPosition:[...target.pos],distanceMm:c.distanceMm,maximumDisplacementMm:limit,reason:reason.trim()};
 const meta={...target.meta,sourceBranchIds:[...new Set([target.meta?.sourceBranchId,...(target.meta?.sourceBranchIds||[]),source.meta?.sourceBranchId,...(source.meta?.sourceBranchIds||[])].filter(Boolean))],userReferenceConnections:[...(target.meta?.userReferenceConnections||[]),evidence]};
 const replacement={...s,...(s.startNode===c.sourceId?{startNode:targetId}:{endNode:targetId}),length:L};
 const tx=multiSpanTransaction(state,[{id:s.id,segments:[replacement]}],{[c.sourceId]:null,[targetId]:{...target,meta}});
 return tx?{...tx,selectedNodeId:targetId}:null;
}

// Imported exact is historical evidence. Verify both branches still own the
// same live port after deletion, splitting or other topology edits.
export function liveReferenceState(nodes,segments,link,review){
 const explicit=referenceEvidence(review,link);
 if(explicit)return {status:'CONNECTED_EXPLICIT',nodeId:explicit.liveNodeId};
 if(link.status!=='exact')return {status:'UNRESOLVED'};
 const a=link.canonicalSourceNode??link.sourceNode,b=link.canonicalTargetNode??link.targetNode;
 const adjacent=connectionIndex(segments).byNode.get(a)||[];
 if(a&&a===b&&nodes[a]&&adjacent.some(s=>branchOf(s)===link.branchId)&&adjacent.some(s=>branchOf(s)===link.targetBranchId))return {status:'CONNECTED_SOURCE_EXACT',nodeId:a};
 return {status:'SOURCE_EXACT_NO_LONGER_CONNECTED'};
}
