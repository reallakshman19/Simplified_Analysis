// Preserve the converter's structured issue evidence, not a text-only
// warning. Unknown source restraint slots are deliberately not interpreted.
const num=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
const id=v=>Number.isInteger(v)&&v>0?v:null;
const vec=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)?v:null;
export function cii14SourceIssueRows(graph){
 return (graph.diagnostics??[]).map((d,i)=>{
  const code=String(d.code??'UNKNOWN'),s=d.slot,slot=s&&typeof s==='object'?{node:id(s.node),type:id(s.type),cnode:num(s.cnode),element:id(s.el),field3:num(s.stiffness),field4:num(s.gap),field5:num(s.friction),cosines:vec(s.cosines)}:null;
  const category=code==='CII_UXML_RESTRAINT_TYPE_NOT_MAPPED'?'UNMAPPED_RESTRAINT':code==='CII_UXML_RESTRAINT_CNODE'?'CONNECTED_RESTRAINT':code==='CII_HANGER_NOT_SUPPORTED'?'HANGER':/PLACEMENT|POSITION_CONFLICT|DISPLAY_RESIDUAL|BEND_DOES_NOT_FIT|TEE_RUN_NOT_STRAIGHT|SECTION_CHANGE/.test(code)?'GEOMETRY':code==='CII_UXML_RESTRAINT_STIFFNESS'?'RELATED_EVIDENCE':'OTHER_SOURCE';
  const stations=[...new Set([slot?.node,slot?.cnode,id(d.node),id(d.cnode),id(d.seededNode),...(Array.isArray(d.affectedNodes)?d.affectedNodes.map(id):[])].filter(x=>x!=null&&x>0))];
  return {id:'CII14-ISSUE-'+(i+1),code,category,message:String(d.message??code),sourceSeverity:String(d.sourceSeverity??d.severity??'unknown'),element:slot?.element??id(d.element),stations,slot,sourceDeltaMm:vec(d.sourceDeltaMm),displayDeltaMm:vec(d.displayDeltaMm),gapMm:num(d.gapMm??d.maxGapMm),actionable:category!=='RELATED_EVIDENCE'};
 });
}
export function liveCii14IssueWitness(row,nodes,segments,records){
 const stations=new Set(row.stations.map(String));
 const nodeIds=Object.entries(nodes).filter(([,n])=>stations.has(String(n.meta?.sourceNodeId??''))).map(([key])=>key);
 const elementOwners=new Set(row.element==null?[]:records.filter(r=>r.raw?.rawAttributes?.['CII-ELEMENT']===row.element&&r.type!=='SUPPORT').map(r=>r.id));
 const segmentIds=segments.filter(s=>elementOwners.has(s.properties?.sourceRecordId??s.sourceRecordId)||elementOwners.has(s.properties?.sourceComponentUid??s.sourceComponentUid)).map(s=>s.id);
 return {nodeIds,segmentIds};
}
