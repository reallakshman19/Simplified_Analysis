// SK15: reviewed source-generator projection, never a distance-based repair.
// Original branch and component attributes are immutable. Only exact, reciprocal
// source witnesses can generate a missing fitting leg or a point attachment.
import {mapPoint} from '../../core/geometry/projectFrame.js';
import {connectedGroups,validateSketchTopology} from '../topology/validateSketchTopology.js';
import {connectivityInventory} from '../topology/spatialEndIndex.js';
import {connectionIndex} from '../commands/connectionIndex.js';
import {referenceReviewIndex,liveReferenceState} from '../commands/sourceReferenceReview.js';
import {appendHistory} from '../commands/historyRetention.js';

const coord=p=>p&&[p.x,p.y,p.z].every(Number.isFinite)?[p.x,p.y,p.z]:null;
const eq=(a,b)=>!!a&&!!b&&a.length===3&&b.length===3&&a.every((x,i)=>x===b[i]);
const delta=(a,b)=>a.map((x,i)=>x-b[i]),len=(a,b)=>Math.hypot(...delta(a,b));
const edgeOwner=s=>s.properties?.sourceBranchId;
const rowKey=l=>JSON.stringify([l.branchId,l.field,l.reference]);
const finite=p=>p?.length===3&&p.every(Number.isFinite);
const attrs=r=>r?.raw?.attributes??{};
const aliases=r=>[attrs(r).REF,attrs(r).NAME,r.name].filter(Boolean);
const boundaryFields=[['HREF','HPOS'],['TREF','TPOS']];
const protectedNode=n=>n?.type!=='free'||n?.support||n?.supportType&&n.supportType!=='free'||Object.values(n?.restraint??{}).some(Boolean)||n?.meta?.authoredSupport||n?.meta?.sourceSupportRecords?.length||n?.meta?.uxmlSupportRecords?.length;
const assigned=n=>n?.type!=='free'||n?.support||n?.supportType&&n.supportType!=='free'||Object.values(n?.restraint??{}).some(Boolean)||n?.meta?.authoredSupport;
const isPointInstrument=r=>r?.type==='INST'&&coord(attrs(r).POS)&&['APOS','LPOS','BPOS'].every(k=>!coord(attrs(r)[k])||eq(coord(attrs(r)[k]),coord(attrs(r).POS)));
const indexed=(items,keys)=>{const m=new Map();for(const item of items)for(const key of new Set(keys(item)))if(key){const v=m.get(key)||[];v.push(item);m.set(key,v);}return m;};
const unique=(m,k)=>m.get(k)?.length===1?m.get(k)[0]:null;

function sourceContext(s){
 const m=s.sourceModel;if(m?.schema!=='inputxml-managed-stage/v1'||!Array.isArray(m.branches)||!Array.isArray(m.records)||!Array.isArray(m.links))return null;
 const idx=connectionIndex(s.segments),branches=new Map(m.branches.map(b=>[b.id,b])),names=indexed(m.branches,b=>[b.name,b.attributes?.NAME,b.attributes?.REF]),records=new Map(m.records.map(r=>[r.id,r])),refs=indexed(m.records,aliases),byBranch=indexed(m.records,r=>[r.branchId]),pos=indexed(Object.entries(s.nodes),([,n])=>[n.pos?.join('|')]);
 const project=p=>{const q=coord(p);return q&&m.appliedOrientation?mapPoint(q,m.appliedOrientation):q;};
 const at=(p,branch,connected=true)=>{if(!finite(p))return null;const matches=(pos.get(p.join('|'))||[]).filter(([id,n])=>connected?(idx.byNode.get(id)||[]).some(x=>edgeOwner(x)===branch):n.meta?.sourceBranchId===branch&&!(idx.byNode.get(id)||[]).length);return matches.length===1?matches[0][0]:null;};
 const sourceSpans=r=>r.entityIds.map(id=>idx.byId.get(id)).filter(Boolean);
 return {m,idx,branches,names,records,refs,byBranch,project,at,sourceSpans};
}

function geometryCandidate(s,c,b,field,r,portRaw,reciprocal){
 const a=attrs(r),center=c.project(a.POS),end=c.project(portRaw),sourceNode=c.at(end,b.id);
 if(!center||!end||r.branchId===b.id)return {reason:'MISSING_OR_DEGENERATE_LIVE_PORT'};
 if(!(len(center,end)>1e-6))return {reason:'COINCIDENT_DEGENERATE_FITTING_PORT',witness:{center,port:end,distanceMm:len(center,end)}};
 if(!sourceNode){
  // Diagnose the boundary from original child order, not nearest geometry elsewhere.
  const route=(c.byBranch.get(b.id)||[]).filter(r=>!r.classification&&r.type!=='SUPPORT'&&coord(attrs(r).APOS)&&coord(attrs(r).LPOS)&&!eq(coord(attrs(r).APOS),coord(attrs(r).LPOS)));
  const child=field==='HREF'?route[0]:route.at(-1),portField=field==='HREF'?'APOS':'LPOS',boundary=c.project(attrs(child)[portField]);
  return {reason:'NO_EXACT_LIVE_BRANCH_PORT',witness:boundary?{boundaryRecordId:child.id,portField,declaredPort:end,orderedChildPort:boundary,distanceMm:len(end,boundary)}:null};
 }
 if(r.raw?.attributes?.LOCK==='true'||assigned(s.nodes[sourceNode]))return {reason:'LOCKED_OR_PROTECTED_PORT'};
 // A declared BPOS is authoritative. Never overwrite or extend a conflicting port.
 const bp=c.project(a.BPOS);if(bp&&!eq(bp,end))return {reason:'CONFLICTING_DECLARED_BPOS'};
 const existing=c.sourceSpans(r),p=c.project(a.APOS),q=c.project(a.LPOS);
 if(r.type==='TEE'){
  if(existing.length!==1||!p||!q||eq(p,q)||eq(center,p)||eq(center,q))return {reason:'UNSUPPORTED_TEE_PROJECTION'};
  const old=existing[0],start=s.nodes[old.startNode],finish=s.nodes[old.endNode];
  if(old.properties?.sourceRecordId!==r.id||old.properties?.type!=='TEE'||!eq(start?.pos,p)||!eq(finish?.pos,q)||old.properties?.componentMechanicsReview)return {reason:'LIVE_TEE_PORTS_CHANGED'};
  if(c.at(center,r.branchId)||Object.hasOwn(s.nodes,r.id+'-SK15-center'))return {reason:'CENTER_OCCUPIED_OR_ALREADY_PROJECTED'};
  const legs=[p,q,end].map(x=>delta(x,center)),unit=legs.map(x=>x.map(v=>v/Math.hypot(...x)));
  if(unit.some((u,i)=>unit.slice(i+1).some(v=>{const d=u.reduce((sum,x,j)=>sum+x*v[j],0);return Math.abs(d)>1e-5&&Math.abs(d+1)>1e-5;})))return {reason:'NONORTHOGONAL_OR_SAME_DIRECTION_TEE_PORTS'};
  return {candidate:{id:'fitting:'+r.id,kind:'TEE_THREE_PORT',branchId:b.id,field,reference:b.attributes[field],recordId:r.id,recordBranchId:r.branchId,reciprocal,sourceNode,center,port:end,oldSpanId:old.id,runStart:old.startNode,runEnd:old.endNode,centerNode:r.id+'-SK15-center',lengthMm:len(center,end),keys:[rowKey({branchId:b.id,field,reference:b.attributes[field]})]}};
 }
 if(r.type==='OLET'){
  const centerNode=c.at(center,r.branchId);
  if(existing.length||!centerNode||!eq(p,center)||!eq(q,center)||!r.entityIds.includes(centerNode))return {reason:'OLET_CENTER_NOT_EXACT_LIVE_HOST'};
  if(assigned(s.nodes[centerNode]))return {reason:'LOCKED_OR_PROTECTED_PORT'};
  return {candidate:{id:'fitting:'+r.id,kind:'OLET_BRANCH_LEG',branchId:b.id,field,reference:b.attributes[field],recordId:r.id,recordBranchId:r.branchId,reciprocal,sourceNode,center,port:end,centerNode,lengthMm:len(center,end),keys:[rowKey({branchId:b.id,field,reference:b.attributes[field]})]}};
 }
 return {reason:'UNSUPPORTED_COMPONENT'};
}

function pointCandidate(s,c,b,field,target,portRaw,back){
 const end=c.project(portRaw),other=c.project(target.attributes?.[back==='HREF'?'HPOS':'TPOS']);
 if(!eq(end,other))return null;
 for(const [pointBranch,hostBranch,pointField,hostField] of [[b,target,field,back],[target,b,back,field]]){
  const nonSupport=(c.byBranch.get(pointBranch.id)||[]).filter(r=>!r.classification&&r.type!=='SUPPORT');
  if(nonSupport.length!==1||!isPointInstrument(nonSupport[0]))continue;
  const r=nonSupport[0];if(!eq(c.project(attrs(r).POS),end)||r.entityIds.length!==1)continue;
  const sourceNode=c.at(end,pointBranch.id,false),hostNode=c.at(end,hostBranch.id);
  if(!sourceNode||!hostNode||sourceNode===hostNode||r.entityIds[0]!==sourceNode||protectedNode(s.nodes[sourceNode])||protectedNode(s.nodes[hostNode]))continue;
  if((c.byBranch.get(pointBranch.id)||[]).some(x=>x.id!==r.id&&x.entityIds.includes(sourceNode)))continue;
  return {id:'point:'+r.id,kind:'POINT_INSTRUMENT_ATTACHMENT',branchId:pointBranch.id,field:pointField,reference:pointBranch.attributes[pointField],recordId:r.id,recordBranchId:pointBranch.id,hostBranchId:hostBranch.id,reciprocal:hostField,sourceNode,centerNode:hostNode,center:end,port:end,lengthMm:0,keys:[rowKey({branchId:pointBranch.id,field:pointField,reference:pointBranch.attributes[pointField]}),rowKey({branchId:hostBranch.id,field:hostField,reference:hostBranch.attributes[hostField]})]};
 }
 return null;
}

export function stagedSourceReview(s){
 const c=sourceContext(s);if(!c)return null;
 const refs=[],candidates=new Map(),reciprocalCrefs=new Set(),links=new Map(c.m.links.map(l=>[rowKey(l),l]));
 const receipts=c.m.topologyRepairs??[],live=referenceReviewIndex(s.nodes,s.segments);
 for(const b of c.m.branches)for(const [field,pf] of boundaryFields){
  const reference=b.attributes?.[field],p=b.attributes?.[pf],k=rowKey({branchId:b.id,field,reference});let status,detail,targetBranchId=null,recordId=null,candidateId=null,witness=null;
  const historical=links.get(k);
  if(!reference){status='BOUNDARY_UNDECLARED';detail='No source reference; terminal condition not inferred.';}
  else if(!coord(p)){status='HOLD';detail='MISSING_SOURCE_COORDINATE';}
  else if(receipts.some(r=>r.keys.includes(k))){status=live.has(k)?'REVIEWED_PROJECTION':'HOLD';detail=live.has(k)?'Applied source projection; live geometry verified.':'STALE_REVIEWED_PROJECTION';}
  else {
   const target=unique(c.names,reference),r=unique(c.refs,reference);
   if(target&&target.id!==b.id){
    targetBranchId=target.id;
    const backs=boundaryFields.filter(([f])=>[b.name,b.attributes?.NAME,b.attributes?.REF].includes(target.attributes?.[f])&&target.attributes?.[f]).map(([f])=>f);
    if(historical?.status==='exact'){const exact=liveReferenceState(s.nodes,s.segments,historical,live).status==='CONNECTED_SOURCE_EXACT';status=exact?'EXACT_EXISTING':'HOLD';detail=!exact?'STALE_EXACT_SOURCE_PORT':backs.length===1?'Reciprocal exact source port':'Historical exact source port; reciprocity separately unproved';}
    else if(backs.length===1){
     const point=pointCandidate(s,c,b,field,target,p,backs[0]);if(point){candidateId=point.id;candidates.set(point.id,point);status='SOURCE_BACKED';detail=point.kind;}
     else {status='HOLD';detail='RECIPROCAL_BRANCH_PORT_MISMATCH_OR_UNSUPPORTED_POINT';}
    } else {status='HOLD';detail='MISSING_OR_AMBIGUOUS_RECIPROCAL_BRANCH_REFERENCE';}
   }else if(r&&r.branchId!==b.id&&!target){
    targetBranchId=r.branchId;recordId=r.id;
    if(['TEE','OLET'].includes(r.type)&&unique(c.names,attrs(r).CREF)?.id===b.id){
     reciprocalCrefs.add(r.id);
     const matching=boundaryFields.filter(([f])=>aliases(r).includes(b.attributes?.[f]));
     const v=matching.length===1?geometryCandidate(s,c,b,field,r,p,'CREF'): {reason:'AMBIGUOUS_BRANCH_PORT'};
     if(v.candidate){candidateId=v.candidate.id;candidates.set(candidateId,v.candidate);status='SOURCE_BACKED';detail=v.candidate.kind;}
     else {status='HOLD';detail=v.reason;witness=v.witness??null;}
    }else if(historical?.status==='exact'){const exact=liveReferenceState(s.nodes,s.segments,historical,live).status==='CONNECTED_SOURCE_EXACT';status=exact?'EXACT_EXISTING':'HOLD';detail=exact?'Historical exact source port':'STALE_EXACT_SOURCE_PORT';}
    else {status='HOLD';detail='MISSING_RECIPROCAL_CREF_OR_UNSUPPORTED_RECORD';}
   }else {status='HOLD';detail=c.names.has(reference)||c.refs.has(reference)?'AMBIGUOUS_OR_SELF_REFERENCE':'EXTERNAL_OR_MISSING_REFERENCE';}
  }
  refs.push({key:k,branchId:b.id,field,reference:reference??null,sourcePosition:coord(p),targetBranchId,recordId,status,detail,candidateId,...(witness?{witness}:{})});
 }
 // Every CREF gets its own evidence row, including a missing reciprocal endpoint.
 const crefs=c.m.records.filter(r=>attrs(r).CREF).map(r=>{const target=unique(c.names,attrs(r).CREF),candidate=candidates.get('fitting:'+r.id);return {recordId:r.id,branchId:r.branchId,reference:attrs(r).CREF,targetBranchId:target?.id??null,status:receipts.some(x=>x.recordId===r.id)?(receipts.find(x=>x.recordId===r.id).keys.every(k=>live.has(k))?'REVIEWED_PROJECTION':'HOLD_STALE_PROJECTION'):candidate?'SOURCE_BACKED':reciprocalCrefs.has(r.id)?'HOLD_RECIPROCAL_GEOMETRY':target?'HOLD_MISSING_RECIPROCAL':'HOLD_EXTERNAL_OR_AMBIGUOUS',candidateId:candidate?.id??null};});
 return {references:refs,crefs,candidates:[...candidates.values()]};
}

export function stagedTopologyInventory(s,tolerance=7){
 const review=stagedSourceReview(s);if(!review)return null;
 const inv=connectivityInventory(s,tolerance);if(!inv)return null;
 const rByEntity=indexed(s.sourceModel.records,r=>r.entityIds),candidateNodes=indexed(review.candidates,r=>[r.sourceNode,r.centerNode,r.runStart,r.runEnd]);
 const candidateIds=ids=>[...new Set(ids.flatMap(id=>(candidateNodes.get(id)||[]).map(r=>r.id)))];
 const boundaryByNode=new Map();for(const r of review.references){if(!r.sourcePosition)continue;const p=s.sourceModel.appliedOrientation?mapPoint(r.sourcePosition,s.sourceModel.appliedOrientation):r.sourcePosition;for(const e of inv.ends)if(eq(e.position,p)&&(s.nodes[e.id].meta?.sourceBranchId===r.branchId||s.nodes[e.id].meta?.sourceBranchIds?.includes(r.branchId))){const list=boundaryByNode.get(e.id)||[];list.push({key:r.key,status:r.status,detail:r.detail});boundaryByNode.set(e.id,list);}}
 const ends=inv.ends.map(e=>({...e,candidates:candidateIds([e.id]),boundaryEvidence:boundaryByNode.get(e.id)||[],classification:candidateNodes.has(e.id)?'SOURCE_BACKED_REVIEW':boundaryByNode.get(e.id)?.some(x=>x.status==='BOUNDARY_UNDECLARED')?'UNDECLARED_BOUNDARY_REVIEW':'TERMINAL_REVIEW'}));
 const orphans=inv.orphans.map(e=>{const rows=rByEntity.get(e.id)||[];return {...e,records:rows.map(r=>r.id),types:[...new Set(rows.map(r=>r.type))],candidates:candidateIds([e.id]),classification:candidateNodes.has(e.id)?'SOURCE_BACKED_POINT_ATTACHMENT':rows.some(r=>r.type==='SUPPORT'||r.classification)?'SUPPORT_CUSTODY_HOLD':rows.some(isPointInstrument)?'POINT_FEATURE_REVIEW':'ORPHAN_UNRESOLVED'};});
 const nearby=inv.nearby.map(p=>({...p,candidates:candidateIds([p.a,p.b]),classification:'PROXIMITY_ONLY_NO_REPAIR'}));
 const groups=inv.groups.map((g,i)=>{const c=candidateIds(g.nodeIds);return {id:i+1,nodeCount:g.nodeIds.length,memberCount:g.segmentIds.length,nodeIds:g.nodeIds,segmentIds:g.segmentIds,candidates:c,boundaryEvidence:g.nodeIds.flatMap(id=>boundaryByNode.get(id)||[]),classification:c.length?'SOURCE_BACKED_REVIEW':'SEPARATE_SYSTEM_OR_UNRESOLVED'};});
 return {...review,groups,ends,orphans,nearby,custody:inv.custody,truncated:inv.truncated,totals:{groups:groups.length,ends:ends.length,orphans:orphans.length,nearby:nearby.length,references:review.references.length,crefs:review.crefs.length,candidates:review.candidates.length}};
}

// Preview and apply a selected, regenerated projection against exact live
// graph and immutable source records; no coordinate of an existing live port
// changes. Mechanical values are deliberately NOT copied from a host pipe.
function constructProjection(s,ids){
 const c=sourceContext(s),review=stagedSourceReview(s);
 if(!c||!review||!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||ids.length>review.candidates.length)return null;
 const byId=new Map(review.candidates.map(r=>[r.id,r])),selected=ids.map(id=>byId.get(id));if(selected.some(r=>!r))return null;
 const nodes={...s.nodes},segments=s.segments.slice(),records=s.sourceModel.records.slice(),recordSlot=new Map(records.map((r,i)=>[r.id,i])),receipts=[],added=new Set(),removed=new Set();
 function add(s){if(added.has(s.id)||c.idx.byId.has(s.id))return false;added.add(s.id);segments.push(s);return true;}
 for(const v of selected){
  const r=c.records.get(v.recordId),a=attrs(r);if(!r||!nodes[v.sourceNode]||!eq(nodes[v.sourceNode].pos,v.port))return null;
  const receipt={...v,edges:[],nodePositions:{},mechanics:'GEOMETRY_ONLY_UNQUALIFIED'};
  if(v.kind==='POINT_INSTRUMENT_ATTACHMENT'){
   const source=nodes[v.sourceNode],host=nodes[v.centerNode];if(!host||protectedNode(source)||protectedNode(host)||!eq(host.pos,v.center)||removed.has(v.sourceNode))return null;
   delete nodes[v.sourceNode];removed.add(v.sourceNode);
   nodes[v.centerNode]={...host,meta:{...host.meta,sourceBranchIds:[...new Set([host.meta?.sourceBranchId,...(host.meta?.sourceBranchIds||[]),v.branchId].filter(Boolean))],sourcePointRecords:[...new Set([...(host.meta?.sourcePointRecords||[]),v.recordId])]}};
   records[recordSlot.get(v.recordId)]={...r,entityIds:[v.centerNode],sourcePointAttachment:{status:'EXACT_RECIPROCAL_POINT',originalNode:v.sourceNode,hostNode:v.centerNode}};
   receipt.nodePositions[v.centerNode]=v.center;
  }else{
   const old=v.oldSpanId?c.idx.byId.get(v.oldSpanId):null;
   // All three fitting legs are geometry only, not full pipe properties.
   const props={...(old?.properties??{}),type:r.type,sourceRecordId:r.id,sourceComponentUid:r.sourceUid,sourceBranchId:r.branchId,sourceAttributes:r.raw.enrichedAttributes??{},componentMechanicsReview:'GEOMETRY_ONLY_UNQUALIFIED',sourceProjectionBasis:'RECIPROCAL_CREF_EXACT_PORT'};
   const piece=(suffix,startNode,endNode)=>({id:r.id+'-SK15-'+suffix,startNode,endNode,sourceComponentUid:r.sourceUid,properties:{...props,sourcePortRole:suffix}});
   const pieces=[];
   if(v.kind==='TEE_THREE_PORT'){
    if(!old||nodes[v.centerNode]||!nodes[v.runStart]||!nodes[v.runEnd]||!eq(nodes[v.runStart].pos,c.project(a.APOS))||!eq(nodes[v.runEnd].pos,c.project(a.LPOS)))return null;
    nodes[v.centerNode]={pos:v.center,type:'free',meta:{sourceBranchId:r.branchId,sourceComponentUid:r.sourceUid,sourceProjectionCenter:r.id}};
    const slot=segments.findIndex(x=>x.id===old.id);if(slot<0)return null;segments.splice(slot,1);
    pieces.push(piece('arrive',v.runStart,v.centerNode),piece('leave',v.centerNode,v.runEnd));
   }else if(v.kind!=='OLET_BRANCH_LEG'||!eq(nodes[v.centerNode]?.pos,v.center))return null;
   pieces.push(piece('branch',v.centerNode,v.sourceNode));
   for(const p of pieces){if(!nodes[p.startNode]||!nodes[p.endNode]||len(nodes[p.startNode].pos,nodes[p.endNode].pos)<=1e-6||!add(p))return null;receipt.edges.push({id:p.id,startNode:p.startNode,endNode:p.endNode});receipt.nodePositions[p.startNode]=nodes[p.startNode].pos;receipt.nodePositions[p.endNode]=nodes[p.endNode].pos;}
   records[recordSlot.get(r.id)]={...r,entityIds:[...new Set([...r.entityIds.filter(id=>id!==v.oldSpanId),...pieces.map(x=>x.id)])]};
  }
  const owner=nodes[v.centerNode];nodes[v.centerNode]={...owner,meta:{...owner.meta,sourceProjectionWitnesses:[...(owner.meta?.sourceProjectionWitnesses||[]),receipt]}};
  receipts.push(receipt);
 }
 if(validateSketchTopology(nodes,segments).issues.some(x=>x.severity==='error'))return null;
 const sourceModel={...s.sourceModel,records,topologyRepairs:[...(s.sourceModel.topologyRepairs??[]),...receipts]};
 return {nodes,segments,sourceModel,receipts,groups:connectedGroups(nodes,segments).length,orphanCount:Object.keys(nodes).length-new Set(segments.flatMap(x=>[x.startNode,x.endNode])).size};
}
export function previewStagedProjection(s,ids){
 if(s.interactionMode!=='edit')return null;
 const result=constructProjection(s,ids);if(!result)return null;
 return {nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel,revision:s.modelRevision,epoch:s.interactionEpoch,ids:[...ids],receipts:result.receipts,groupsBefore:connectedGroups(s.nodes,s.segments).length,groupsAfter:result.groups,orphansAfter:result.orphanCount,segmentDelta:result.segments.length-s.segments.length};
}
export function commitStagedProjection(s,p){
 if(!p||s.interactionMode!=='edit'||p.nodes!==s.nodes||p.segments!==s.segments||p.sourceModel!==s.sourceModel||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch)return null;
 const r=constructProjection(s,p.ids);if(!r||JSON.stringify(r.receipts)!==JSON.stringify(p.receipts)||r.groups!==p.groupsAfter)return null;
 return {nodes:r.nodes,segments:r.segments,sourceModel:r.sourceModel,history:{past:appendHistory(s.history.past,{nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel},s.historyLimit),future:[]},selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},snapNodeId:null,transformPreview:null,repairPreview:null};
}
