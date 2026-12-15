import {connectionIndex} from './connectionIndex.js';
// Derive current record ownership from live topology, not stale import totals.
export function liveSupportCustody(nodes,segments,sourceModel){
 const idx=connectionIndex(segments),owners=new Map();
 for(const [id,n] of Object.entries(nodes))for(const recordId of new Set([
  ...(n.meta?.sourceSupportRecords??[]),
  ...(n.meta?.uxmlSupportRecords??[]).map(row=>row.componentId),
  ...(n.meta?.sourceSupportEvidence??[]).map(row=>row.recordId),
 ].filter(Boolean))){
  if(!owners.has(recordId))owners.set(recordId,[]);
  owners.get(recordId).push({id,connected:!!idx.byNode.get(id)?.length,restraintAssigned:!!(n.support||n.supportType&&n.supportType!=='free'||['anchor','guide','support','rest','spring'].includes(n.type)||Object.values(n.restraint||{}).some(Boolean))});
 }
 const records=(sourceModel?.records||[]).filter(r=>r.type==='SUPPORT'||r.classification);
 return records.map(r=>{const hits=owners.get(r.id)||[];return {recordId:r.id,branchId:r.branchId,owners:hits,status:hits.length>1?'DUPLICATE':!hits.length?'NO_LIVE_NODE':hits[0].connected?'CONNECTED':'UNATTACHED',restraintAssigned:hits.length===1&&hits[0].restraintAssigned};});
}
