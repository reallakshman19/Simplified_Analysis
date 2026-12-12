import {connectionIndex} from './connectionIndex.js';
import {multiSpanTransaction} from './multiSpanTransaction.js';
const explicit=n=>!!(n.support||n.supportType&&n.supportType!=='free'||n.type!=='free'||Object.keys(n.restraint||{}).length||n.frictionFactor!=null||n.gap_mm!=null||n.spring_N_per_mm!=null||n.properties?.gap_mm!=null||n.properties?.spring_N_per_mm!=null);
export function supportPortCandidates(state,nodeId){
 const n=state.nodes[nodeId],idx=connectionIndex(state.segments),branch=n?.meta?.sourceBranchId;
 if(!branch||!n.meta.sourceSupportRecords?.length||idx.byNode.get(nodeId)?.length||explicit(n))return [];
 const ids=new Set((idx.byBranch.get(branch)||[]).flatMap(s=>[s.startNode,s.endNode]));
 return [...ids].filter(id=>id!==nodeId&&state.nodes[id]).map(id=>({id,distanceMm:Math.hypot(...state.nodes[id].pos.map((v,i)=>v-n.pos[i]))})).sort((a,b)=>a.distanceMm-b.distanceMm||a.id.localeCompare(b.id));
}
export function attachSupportAtPort(state,nodeId,targetId,limit,basis){
 if(!Number.isFinite(limit)||limit<0||typeof basis!=='string'||!basis.trim())return null;
 const c=supportPortCandidates(state,nodeId).find(x=>x.id===targetId);
 if(!c||c.distanceMm>limit)return null;
 const source=state.nodes[nodeId],target=state.nodes[targetId],a=source.meta,b=target.meta||{};
 const evidence={status:'USER_RECONCILED_EXISTING_PORT',originalNodeId:nodeId,originalPosition:[...source.pos],position:[...target.pos],distanceMm:c.distanceMm,maximumDisplacementMm:limit,basis:basis.trim(),recordIds:[...a.sourceSupportRecords],originalSource:structuredClone(source)};
 const records=[...new Set([...(b.sourceSupportRecords||[]),...a.sourceSupportRecords])];
 const supportEvidence=[...new Map([...(b.sourceSupportEvidence||[]),...(a.sourceSupportEvidence||[])].map(e=>[e.recordId,e])).values()];
 const meta={...b,sourceSupportRecords:records,sourceSupportEvidence:supportEvidence,sourceSupportTypes:[...new Set([...(b.sourceSupportTypes||[]),...(a.sourceSupportTypes||[])])],userSupportPortAttachments:[...(b.userSupportPortAttachments||[]),evidence]};
 const tx=multiSpanTransaction(state,[],{[nodeId]:null,[targetId]:{...target,meta}});
 return tx?{...tx,selectedNodeId:targetId}:null;
}
