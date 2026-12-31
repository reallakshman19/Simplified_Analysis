import {nativeRigidSpanTransferWitness} from './cii14RigidSpanAuthority.js';
import {verifyCii14NativeReview} from './cii14NativeReview.js';
import {stableJson} from './ciiReviewCustody.js';
import {pushIsoHistory} from '../isoRouteModel.js';
const fail=reason=>({ok:false,reason}),sub=(a,b)=>a.map((v,i)=>v-b[i]),mag=v=>Math.hypot(...v),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const unit=v=>v.map(x=>x/mag(v));
export function rigidSpanAlternative({native,row,stations,members,station,toleranceMm}){
 if(native.status!=='VERIFIED_ORIGINAL_BYTES'||!row||!Number.isFinite(toleranceMm)||toleranceMm<=0||![row.from,row.to].includes(station))return fail('Choose one exact native rigid owner, endpoint and explicit positive tolerance.');
 const node=stations.find(n=>n.station===station),fixed=stations.find(n=>n.station===(station===row.from?row.to:row.from));
 if(!node||!fixed||node.protected||native.rows.some(x=>x.node===station||x.cnode===station)||native.geometry.anchors.some(x=>x.node===station)||[...(native.forces?.rows??[]),...(native.displacements?.rows??[]),...(native.misc?.hangers??[])].some(x=>x.node===station))return fail('Endpoint is absent or protected by original support, connected restraint or coordinate anchor.');
 const adjacent=members.filter(m=>m.a===node.id||m.b===node.id),rigid=adjacent.find(m=>m.element===row.element),other=adjacent.find(m=>m.element!==row.element);
 if(adjacent.length!==2||!rigid||!other||other.type!=='PIPE'||other.locked||native.rigids.rows.some(x=>x.element===other.element)||native.bends.rows.some(x=>x.element===other.element)||rigid.locked||![rigid.a,rigid.b].includes(fixed.id))return fail('Requires one adjacent straight pipe and one native rigid; no branch or other fitting.');
 const far=stations.find(n=>n.id===(other.a===node.id?other.b:other.a)),v=sub(node.point,fixed.point),w=far&&sub(far.point,node.point);
 if(!w||mag(v)<=0||mag(w)<=0||dot(unit(v),unit(w))<1-1e-9)return fail('Adjacent pipe must continue straight away from native rigid; no slope or direction alteration.');
 const d=row.lengthMm-mag(v);if(Math.abs(d)<=.02||Math.abs(d)>toleranceMm)return fail('Native rigid length difference is absent or outside selected tolerance.');
 const next=node.point.map((x,i)=>x+unit(v)[i]*d),oldPipe=mag(w),newPipe=mag(sub(far.point,next));
 if(newPipe<=0||dot(sub(far.point,next),w)<=0||Math.abs(newPipe-(oldPipe-d))>1e-6)return fail('Correction would consume or reverse adjacent pipe.');
 return {ok:true,element:row.element,sourceLine:row.sourceLine,station,nodeId:node.id,rigidMemberId:rigid.id,pipeMemberId:other.id,pipeElement:other.element,oldPoint:node.point,newPoint:next,oldRigidLengthMm:mag(v),newRigidLengthMm:row.lengthMm,oldPipeLengthMm:oldPipe,newPipeLengthMm:newPipe,correctionMm:sub(next,node.point),magnitudeMm:Math.abs(d),toleranceMm,authority:'EXPLICIT_RIGID_SPAN_STRAIGHT_CARRIER_ALTERNATIVE',analysisRelease:'BLOCKED'};
}

export async function previewCii14RigidSpanRepair(doc,element,station,toleranceMm,confirmed){
 if(!confirmed||!doc.cii14SourceReview)return fail('Confirm source-backed rigid-span correction in Edit mode.');
 const native=await verifyCii14NativeReview(doc.cii14SourceReview.rawText),row=native.rigids?.rows.find(x=>x.element===element),records=new Map(doc.sourceMap.graph.components.map(r=>[r.id,r]));
 const baseline=doc.sourceTopologyBaseline??doc.sourceMap;
 if(stableJson(baseline.nodes)!==stableJson(doc.nodes)||stableJson(baseline.segments)!==stableJson(doc.segments))return fail('Working edits differ from reviewed source baseline.');
 const stations=doc.nodes.map(n=>({id:n.id,station:Number(n.meta?.ciiStationId),point:[n.x,n.y,n.z],protected:!!(n.restraint&&n.restraint!=='FREE')||!!n.meta?.manualLock||!!n.meta?.isoSupport||!!n.meta?.contacts?.length||!!Object.keys(n.meta?.springs??{}).length}));
 if(stations.filter(n=>n.station===station).length!==1||row&&stations.filter(n=>n.station===(row.from===station?row.to:row.from)).length!==1)return fail('Unique original native endpoint required.');
 const members=doc.segments.map(m=>({id:m.id,a:m.startNodeId,b:m.endNodeId,type:m.type,element:Number(records.get(m.meta?.sourceComponentId)?.rawAttributes?.['CII-ELEMENT']),locked:!!m.meta?.manualLock}));
 const result=rigidSpanAlternative({native,row,stations,members,station,toleranceMm});if(!result.ok)return result;
 if((doc.cii14SourceReview.rigidSpanReviews??[]).some(r=>r.element===element))return fail('Undo existing rigid span correction first.');
 return {ok:true,doc,receipt:{...result,sourceSha256:native.sourceSha256},transferEvidence:nativeRigidSpanTransferWitness(native,result,stations,members,doc.sourceMap.graph)};
}
export function applyCii14RigidSpanRepair(doc,p){
 if(!p?.ok||p.doc!==doc||p.receipt?.authority!=='EXPLICIT_RIGID_SPAN_STRAIGHT_CARRIER_ALTERNATIVE')return null;
 const r=p.receipt,n=doc.nodes.find(x=>x.id===r.nodeId);
 if(!n||stableJson([n.x,n.y,n.z])!==stableJson(r.oldPoint))return null;
 const [x,y,z]=r.newPoint,nodes=doc.nodes.map(q=>q.id===n.id?{...q,x,y,z}:q),baseline=doc.sourceTopologyBaseline??doc.sourceMap;
 return {...doc,nodes,history:pushIsoHistory(doc).history,sourceTopologyBaseline:{...baseline,nodes},cii14SourceReview:{...doc.cii14SourceReview,rigidSpanReviews:[...(doc.cii14SourceReview.rigidSpanReviews??[]),r]}};
}
export async function verifyCii14RigidSpanArchive(doc){
 const saved=doc.cii14SourceReview?.rigidSpanReviews??[];if(!saved.length)return true;
 const {fromIsoUxmlXml}=await import('../isoUxmlCodec.js');let original=fromIsoUxmlXml(doc.cii14SourceReview.rawText);
 for(const r of saved){
  const p=await previewCii14RigidSpanRepair(original,r.element,r.station,r.toleranceMm,true);
  if(!p.ok||stableJson(p.receipt)!==stableJson(r))throw Error('CII14 rigid-span receipt differs from verified original source and straight carrier.');
  const live=doc.nodes.find(n=>n.id===r.nodeId);
  if(!live||stableJson([live.x,live.y,live.z])!==stableJson(r.newPoint))throw Error('CII14 reviewed rigid endpoint differs from archived correction.');
  original=applyCii14RigidSpanRepair(original,p);
 }
 return true;
}
