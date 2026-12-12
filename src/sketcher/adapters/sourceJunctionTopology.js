// Reconstruct only explicit reciprocal source junctions. No proximity snapping.
// The recovered leg is a source centerline idealization, not a catalogue solid.
const xyz=p=>p&&[p.x,p.y,p.z].every(Number.isFinite)?[p.x,p.y,p.z]:null;
const same=(a,b)=>a&&b&&a.every((v,i)=>v===b[i]);
const length=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const branchIds=n=>[n?.meta?.sourceBranchId,...(n?.meta?.sourceBranchIds??[])];
const sourceBore=v=>{const m=String(v??'').match(/^([0-9]+(?:\.[0-9]+)?)\s*mm$/i);return m&&Number(m[1])>0?Number(m[1]):null;};
export function recoverSourceJunctions(nodes,segments,branches,records,links){
 const byRecord=new Map(records.map(r=>[r.id,r])),byBranch=new Map(branches.map(b=>[b.id,b]));
 const bySegment=new Map(segments.map(s=>[s.id,s])),connected=new Set(segments.flatMap(s=>[s.startNode,s.endNode]));
 const ordered=new Map(),degree=new Map();
 for(const r of records)if(!['SUPPORT','ATTA','ANCI'].includes(r.type)){const list=ordered.get(r.branchId)??[];list.push(r);ordered.set(r.branchId,list);}
 for(const s of segments)for(const id of [s.startNode,s.endNode])degree.set(id,(degree.get(id)??0)+1);
 // Resolve explicit raw branch terminal ownership, never the nearest arbitrary port.
 const terminal=l=>{
  const head=l.field==='HREF',tail=l.field==='TREF';if(!head&&!tail)return null;
  const list=ordered.get(l.branchId)??[],r=head?list[0]:list.at(-1),p=xyz(r?.raw?.attributes?.[head?'APOS':'LPOS']);
  if(!p)return null;
  const ids=new Set();
  for(const id of r.entityIds){const s=bySegment.get(id);if(s)for(const n of [s.startNode,s.endNode])if(degree.get(n)===1&&same(nodes[n]?.pos,p)&&branchIds(nodes[n]).includes(l.branchId))ids.add(n);}
  return ids.size===1?{id:[...ids][0],recordId:r.id,point:p}:null;
 };
 const coords=new Map(),claims=new Map(),replacements=new Map(),added=[],receipts=[];
 for(const [id,n] of Object.entries(nodes))for(const b of new Set(branchIds(n)))if(b){const k=b+'|'+n.pos.join('|');const a=coords.get(k)??[];a.push(id);coords.set(k,a);}
 for(const l of links)if(l.targetRecordId){const a=claims.get(l.targetRecordId)??[];a.push(l);claims.set(l.targetRecordId,a);}
 for(const l of links){
  const r=byRecord.get(l.targetRecordId),b=byBranch.get(l.branchId),a=r?.raw?.attributes;
  if(!r||!['TEE','OLET'].includes(r.type)||l.status==='exact'||!['TARGET_COORDINATE_NOT_FOUND','SOURCE_PORT_NOT_FOUND'].includes(l.evidenceClass)||l.referenceCandidateCount!==1||claims.get(r.id)?.length!==1||a?.CREF!==b?.name)continue;
  const declared=l.sourcePortCoordinate,t=l.evidenceClass==='SOURCE_PORT_NOT_FOUND'?terminal(l):null;
  const source=t?.id??l.canonicalSourceNode??l.sourceNode,p=t?.point??declared,c=xyz(a.POS),ap=xyz(a.APOS),lp=xyz(a.LPOS);
  if(!declared||!p||!connected.has(source)||!branchIds(nodes[source]).includes(l.branchId)||!same(nodes[source]?.pos,p)||!c||!ap||!lp||same(c,p))continue;
  const centers=coords.get(r.branchId+'|'+c.join('|'))??[];
  if(centers.length>1)continue;
  let center=centers[0],split=null;
  const original=r.entityIds.map(id=>bySegment.get(id)).filter(Boolean);
  if(r.type==='TEE'){
   if(original.length!==1||same(ap,c)||same(lp,c)||same(ap,lp)||same(p,ap)||same(p,lp))continue;
   const s=original[0];if(!same(nodes[s.startNode]?.pos,ap)||!same(nodes[s.endNode]?.pos,lp))continue;
   center??=r.id+'-junction-node';
   const tail=r.id+'-junction-run',leg=r.id+'-junction-branch';
   if((!centers.length&&nodes[center])||bySegment.has(tail)||bySegment.has(leg))continue;
   split=[{...s,endNode:center,length:length(ap,c),properties:{...s.properties,sourceJunctionRole:'ARRIVAL_TO_CENTER'}},{...s,id:tail,startNode:center,length:length(c,lp),properties:{...s.properties,sourceJunctionRole:'CENTER_TO_DEPARTURE'}}];
  }else{
   if(original.length||!same(ap,c)||!same(lp,c)||!center||!connected.has(center)||bySegment.has(r.id+'-junction-branch'))continue;
  }
  if(center===source)continue;
  const bore=sourceBore(b.attributes?.[l.field==='HREF'?'HBOR':'TBOR']);
  // Source branch nominal size, not the host's nominal size or an assumed catalogue OD.
  const id=r.id+'-junction-branch',evidence={branchId:l.branchId,field:l.field,reference:l.reference,targetRecordId:r.id,center:[...c],branchPort:[...p],basis:t?'RECIPROCAL_CREF_AND_RAW_TERMINAL_PORT':'RECIPROCAL_CREF_AND_BRANCH_ENDPOINT',...(t?{declaredBranchPort:[...declared],terminalRecordId:t.recordId,declaredPortResidualMm:length(declared,p)}:{})};
  if(!nodes[center])nodes[center]={pos:[...c],type:'free',meta:{sourceBranchId:r.branchId,sourceJunctionRecordId:r.id}};
  if(split){replacements.set(original[0].id,split);r.entityIds=r.entityIds.flatMap(x=>x===original[0].id?split.map(s=>s.id):[x]);}
  const leg={id,startNode:center,endNode:source,length:length(c,p),sourceComponentUid:r.sourceUid,properties:{type:r.type,sourceRecordId:r.id,sourceBranchId:r.branchId,sourceComponentUid:r.sourceUid,bore,sourceJunctionRole:'CENTER_TO_REFERENCED_BRANCH_PORT',sourceJunctionEvidence:evidence,sourceGeometryBasis:'SOURCE_CENTERLINE_IDEALIZATION'}};
  added.push(leg);r.entityIds.push(id);Object.assign(l,{originalStatus:l.status,originalEvidenceClass:l.evidenceClass,status:'exact',evidenceClass:'RECONSTRUCTED_EXPLICIT_JUNCTION',canonicalSourceNode:source,canonicalTargetNode:source,junctionEvidence:evidence});receipts.push({recordId:r.id,type:r.type,segmentId:id,...evidence});
 }
 return {segments:segments.flatMap(s=>replacements.get(s.id)??[s]).concat(added),receipts};
}
