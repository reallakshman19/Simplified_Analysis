import {referencePortChoices,reconcileReferencePort} from './sourceReferenceReview.js';
import {attachSourceSupports,sourceSupportCandidates} from './attachSourceSupport.js';
import {liveSupportCustody} from './liveSupportCustody.js';
import {connectedGroups,validateSketchTopology} from '../topology/validateSketchTopology.js';
const basis=s=>({nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel,revision:s.modelRevision,epoch:s.interactionEpoch});
const current=(s,p)=>s.interactionMode!=='view'&&p&&p.nodes===s.nodes&&p.segments===s.segments&&p.sourceModel===s.sourceModel&&p.revision===s.modelRevision&&p.epoch===s.interactionEpoch;
const supportOwned=n=>!!(n?.meta?.sourceSupportRecords?.length||n?.meta?.uxmlSupportRecords?.length||n?.meta?.sourceSupportEvidence?.length||n?.meta?.authoredSupport||n?.support||n?.supportType&&n.supportType!=='free'||Object.values(n?.restraint??{}).some(Boolean));
const valid=s=>validateSketchTopology(s.nodes,s.segments).issues.filter(x=>x.severity==='error').map(x=>x.code+JSON.stringify(x.data)).sort();
export function previewSourceReference(s,link,targetId,limit,reason){
 if(s.interactionMode==='view')return null;
 const c=referencePortChoices(s,link).find(v=>v.targetId===targetId),a=c&&s.nodes[c.sourceId],b=c&&s.nodes[c.targetId];
 if(!c||!a||!b||supportOwned(a)||a.meta?.internalPort||b.meta?.internalPort||a.meta?.catalogueTeeGroup||b.meta?.catalogueTeeGroup||a.meta?.uxmlElbows?.length||a.meta?.userReferenceConnections?.length)return null;
 const tx=reconcileReferencePort(s,link,targetId,limit,reason);if(!tx)return null;
 if(JSON.stringify(valid(tx))!==JSON.stringify(valid(s)))return null;
 return {...basis(s),link:structuredClone(link),targetId,limit,reason,positionBefore:[...a.pos],positionAfter:[...b.pos],distanceMm:c.distanceMm,groupsBefore:connectedGroups(s.nodes,s.segments).length,groupsAfter:connectedGroups(tx.nodes,tx.segments).length};
}
export function commitSourceReference(s,p){
 if(!current(s,p))return null;const q=previewSourceReference(s,p.link,p.targetId,p.limit,p.reason);
 return q&&q.distanceMm===p.distanceMm&&q.groupsAfter===p.groupsAfter?reconcileReferencePort(s,p.link,p.targetId,p.limit,p.reason):null;
}
export function previewSourceSupportBatch(s,choices,limit){
 if(s.interactionMode==='view'||!choices?.length)return null;
 const custody=liveSupportCustody(s.nodes,s.segments,s.sourceModel);
 const details=[];for(const x of choices){const n=s.nodes[x.nodeId],c=sourceSupportCandidates(s,x.nodeId).find(v=>v.segmentId===x.segmentId);
  if(!c||!Number.isFinite(limit)||limit<0||c.distanceMm>limit||custody.some(r=>r.status==='DUPLICATE'&&r.owners.some(o=>o.id===x.nodeId)))return null;
  details.push({...x,original:[...n.pos],position:c.position,distanceMm:c.distanceMm,records:[...n.meta.sourceSupportRecords]});}
 const r=attachSourceSupports(s,choices,limit);if(!r.transaction||r.issues.length||r.attached!==choices.length||JSON.stringify(valid(r.transaction))!==JSON.stringify(valid(s)))return null;
 return {...basis(s),choices:structuredClone(choices),limit,details};
}
export function commitSourceSupportBatch(s,p){
 if(!current(s,p))return null;const q=previewSourceSupportBatch(s,p.choices,p.limit);if(!q||JSON.stringify(q.details)!==JSON.stringify(p.details))return null;
 return attachSourceSupports(s,p.choices,p.limit).transaction;
}
