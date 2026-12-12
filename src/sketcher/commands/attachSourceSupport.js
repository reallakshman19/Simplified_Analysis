import {connectionIndex} from './connectionIndex.js';
import {multiSpanTransaction} from './multiSpanTransaction.js';
function candidateFor(state,n,s){
 const p=s?.properties||{};if(p.sourceBranchId!==n.meta.sourceBranchId||p.type!=='PIPE'||p.componentLengthBasis)return null;
 const a=state.nodes[s.startNode]?.pos,b=state.nodes[s.endNode]?.pos;if(!a||!b)return null;
 const v=b.map((x,i)=>x-a[i]),w=n.pos.map((x,i)=>x-a[i]),l2=v.reduce((t,x)=>t+x*x,0);
 if(!(l2>0))return null;const fraction=w.reduce((t,x,i)=>t+x*v[i],0)/l2;
 if(!(fraction>0&&fraction<1))return null;
 const position=a.map((x,i)=>x+fraction*v[i]),distanceMm=Math.hypot(...position.map((x,i)=>x-n.pos[i]));
 return Number.isFinite(distanceMm)?{segmentId:s.id,position,fraction,distanceMm}:null;
}
function unattached(state,nodeId,index){const n=state.nodes[nodeId];return n?.meta?.sourceSupportRecords?.length&&n.meta.sourceBranchId&&!index.byNode.get(nodeId)?.length?n:null;}
export function sourceSupportCandidates(state,nodeId){
 const index=connectionIndex(state.segments),n=unattached(state,nodeId,index);
 if(!n)return [];
 return (index.byBranch.get(n.meta.sourceBranchId)||[]).map(s=>candidateFor(state,n,s)).filter(Boolean).sort((a,b)=>a.distanceMm-b.distanceMm||a.segmentId.localeCompare(b.segmentId));
}
export function sourceSupportReviewRows(state){
 const index=connectionIndex(state.segments),rows=[];
 for(const [nodeId,n] of Object.entries(state.nodes))if(n.meta?.sourceSupportRecords?.length&&!index.byNode.get(nodeId)?.length)rows.push({nodeId,branchId:n.meta.sourceBranchId,recordIds:n.meta.sourceSupportRecords,position:n.pos,candidates:sourceSupportCandidates(state,nodeId)});
 return rows;
}
// Each choice is explicit. Multiple attachments to one pipe are ordered splits;
// one undo restores the whole batch. No restraint is inferred.
export function attachSourceSupports(state,choices,maxDisplacementMm){
 const issues=[],groups=new Map(),seen=new Set(),index=connectionIndex(state.segments);
 if(!Number.isFinite(maxDisplacementMm)||maxDisplacementMm<0)return {transaction:null,issues:['Enter a finite nonnegative displacement limit.'],attached:0};
 for(const {nodeId,segmentId} of choices){
  if(seen.has(nodeId)){issues.push(nodeId+': duplicate choice');continue;}seen.add(nodeId);
  const n=unattached(state,nodeId,index),s=index.byId.get(segmentId),c=n&&s?candidateFor(state,n,s):null;
  if(!c||c.distanceMm>maxDisplacementMm){issues.push(nodeId+': selected pipe is no longer an eligible interior within entered limit');continue;}
  if(!groups.has(segmentId))groups.set(segmentId,[]);groups.get(segmentId).push({...c,nodeId,n});
 }
 const edits=[],nodePatch={},used=new Set(index.byId.keys());let attached=0;
 for(const [segmentId,items] of groups){
  const s=index.byId.get(segmentId),a=state.nodes[s.startNode].pos,b=state.nodes[s.endNode].pos,L=Math.hypot(...b.map((v,i)=>v-a[i]));
  items.sort((x,y)=>x.fraction-y.fraction||x.nodeId.localeCompare(y.nodeId));
  const unique=items.filter((x,i)=>{if(i>0&&x.position.every((v,j)=>v===items[i-1].position[j])){issues.push(x.nodeId+': another selected support occupies the same projected port; review individually');return false;}return true;});
  const p={...s.properties,sourceParentSegmentId:s.properties.sourceParentSegmentId??s.id,sourceSplitRole:'USER_SUPPORT_ATTACHMENT'};
  // Only uniform straight pipe is eligible; explicit total weights follow length fractions.
  const splitProperties=f=>{const q={...p};for(const key of ['massKg','componentWeight_kg'])if(Number.isFinite(p[key])){q[key]=p[key]*f;q.sourceSplitMassBasis='UNIFORM_STRAIGHT_PIPE_LENGTH_FRACTION';}if(Number.isFinite(p.component?.componentWeight_kg)){q.component={...p.component,componentWeight_kg:p.component.componentWeight_kg*f};q.sourceSplitMassBasis='UNIFORM_STRAIGHT_PIPE_LENGTH_FRACTION';}return q;};
  const splits=[];let startNode=s.startNode,from=0;
  const nextId=()=>{let id=segmentId+'-attached-support',i=1;while(used.has(id))id=segmentId+'-attached-support-'+i++;used.add(id);return id;};
  for(const c of unique){
   splits.push({...s,id:splits.length?nextId():s.id,startNode,endNode:c.nodeId,length:L*(c.fraction-from),properties:splitProperties(c.fraction-from)});
   nodePatch[c.nodeId]={...c.n,pos:c.position,meta:{...c.n.meta,sourceSupportAttachment:{status:'USER_RECONCILED_PIPE_INTERIOR',sourceSegmentId:s.id,sourceFraction:c.fraction,originalPosition:[...c.n.pos],position:c.position,distanceMm:c.distanceMm,maximumDisplacementMm:maxDisplacementMm,previous:c.n.meta.sourceSupportAttachment??null}}};
   from=c.fraction;startNode=c.nodeId;attached++;
  }
  if(splits.length){splits.push({...s,id:nextId(),startNode,endNode:s.endNode,length:L*(1-from),properties:splitProperties(1-from)});edits.push({id:s.id,segments:splits});}
 }
 const transaction=edits.length?multiSpanTransaction(state,edits,nodePatch):null;
 return {transaction,issues:transaction||!edits.length?issues:[...issues,'Graph changed or split topology could not be reconciled.'],attached:transaction?attached:0};
}
export function attachSourceSupport(state,nodeId,segmentId,maxDisplacementMm){
 const {transaction}=attachSourceSupports(state,[{nodeId,segmentId}],maxDisplacementMm);
 return transaction?{...transaction,selectedNodeId:nodeId}:null;
}
