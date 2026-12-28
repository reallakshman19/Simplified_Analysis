// Group exact source restraint stations, not individual rows. Grouping is
// an ergonomic selection aid; the existing owner-bound projection gate
// still decides whether an explicitly reviewed native law can transfer.
import {buildSupportReview,previewSupportDecision} from './supportMapper.js';
const sorted=x=>Array.isArray(x)?x.map(sorted):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])])):x;
const finite=Number.isFinite;
const signature=r=>JSON.stringify(sorted({kind:r.kind,declared:r.declared,direction:r.direction,sense:r.sense,values:r.values,up:r.upAxis}));
function eligibility(r){
 if(r.frictionConflict)return 'Conflicting source friction aliases.';
 if(r.stale||r.decision||!r.live||r.manual||!r.declared||r.shoe||r.conflict)return 'Review exact source attachment / conflicting or assigned law individually.';
 if(['REST','GUIDE','LINESTOP'].includes(r.kind)&&(!finite(r.values.gap)||!finite(r.values.friction)))return 'Explicit signed gap and friction required; unknown is not zero.';
 try{previewSupportDecision(r);}catch(e){return e.message;}return null;
}
export function groupSupportReviewRows(rows){
 const stations=new Map(),groups=new Map(),unattached=[];
 for(const r of rows){if(!r.nodeId){unattached.push(r.key);continue;}if(!stations.has(r.nodeId))stations.set(r.nodeId,[]);stations.get(r.nodeId).push(r);}
 for(const [node,all] of stations){
  if(all.every(r=>r.decision&&!r.stale))continue;
  const order=[...all].sort((a,b)=>signature(a).localeCompare(signature(b))),key=JSON.stringify(order.map(signature)),reasons=[...new Set(all.map(eligibility).filter(Boolean))];
  // Distinct support source records at a shared node must be individually
  // reconciled; one group preview must never infer their ownership.
  if(new Set(all.map(r=>r.recordId)).size!==1)reasons.push('Multiple source owners at one station; review individually.');
  if(!groups.has(key))groups.set(key,{key,label:order.map(r=>r.kind??'Unknown').join(' + '),stationCount:0,keys:[],nodes:[],reasons:[],basis:order.map(r=>({kind:r.kind,direction:r.direction,sense:r.sense,gap:r.values.gap,friction:r.values.friction,stiffness:r.values.stiffness}))});
  const g=groups.get(key);g.stationCount++;g.nodes.push(node);g.keys.push(...all.filter(r=>!r.decision&&!r.stale).map(r=>r.key));g.reasons.push(...reasons);
 }
 return {groups:[...groups.values()].map(g=>({...g,reasons:[...new Set(g.reasons)],eligible:g.reasons.length===0&&g.keys.length>0})),unattached};
}
export function groupSupportReviewInventory(state,up){return groupSupportReviewRows(buildSupportReview(state,up));}
