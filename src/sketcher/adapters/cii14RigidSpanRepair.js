import {fromUxmlXml} from '../../core/pcd/pcdApi.js';
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
// Explicit correction transfers native rigid span discrepancy onto an
// adjacent straight, unrestrained carrier. Never moves a support, branch,
// another fitting, locked node, or unrelated station; not production release.
import {nativeRigidSpanTransferWitness} from '../../core/geometry/adapters/cii14RigidSpanAuthority.js';
import {verifyCii14NativeReview} from '../../core/geometry/adapters/cii14NativeReview.js';
import {appendHistory} from '../commands/historyRetention.js';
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
export async function previewCii14RigidSpanRepair(s,element,station,toleranceMm,confirmed){
 const src=s.sourceModel;if(!confirmed||s.interactionMode!=='edit'||!src?.cii14GeometryReview)return fail('Confirm source-backed rigid-span correction in Edit mode.');
 const native=await verifyCii14NativeReview(src.rawText),row=native.rigids?.rows.find(x=>x.element===element);
 const records=new Map(src.records.map(r=>[r.id,r]));
 const stations=Object.entries(s.nodes).map(([id,n])=>({id,station:Number(n.meta?.sourceNodeId),point:n.pos,protected:n.type!=='free'||!!n.support||!!n.manualLock||!!n.meta?.manualLock||!!n.meta?.uxmlSupportRecords?.length||Object.values(n.restraint??{}).some(Boolean)}));
 if(stations.filter(n=>n.station===station).length!==1||row&&stations.filter(n=>n.station===(row.from===station?row.to:row.from)).length!==1)return fail('Unique original native endpoint required.');
 const members=s.segments.map(m=>({id:m.id,a:m.startNode,b:m.endNode,type:m.properties?.type,element:Number(records.get(m.properties?.sourceRecordId)?.raw?.rawAttributes?.['CII-ELEMENT']),locked:!!m.manualLock||!!m.properties?.manualLock}));
 const a=rigidSpanAlternative({native,row,stations,members,station,toleranceMm});if(!a.ok)return a;
 const original=prepareSourceImport('uxml',src.rawText,{verticalAxis:'Z'});
 const chain=members.filter(m=>[a.rigidMemberId,a.pipeMemberId].includes(m.id));
 if(src.appliedOrientation||chain.some(m=>[m.a,m.b].some(id=>JSON.stringify(original.nodes[id]?.pos)!==JSON.stringify(s.nodes[id]?.pos))))return fail('Affected original station coordinates changed; independent source geometry review required.');
 if((src.cii14GeometryReview.rigidSpanReviews??[]).some(v=>v.element===element))return fail('Original rigid already has a correction receipt; Undo before replacing.');
 return {ok:true,receipt:{...a,sourceSha256:native.sourceSha256},transferEvidence:nativeRigidSpanTransferWitness(native,a,stations,members,fromUxmlXml(src.rawText.replace(/^\uFEFF/,'').replace(/^\s*<\?xml[^>]*\?>\s*/i,'').trim())),baseSource:src,baseNodes:s.nodes,baseSegments:s.segments,revision:s.modelRevision,epoch:s.interactionEpoch};
}
export function commitCii14RigidSpanRepair(s,p){
 if(!p?.ok||p.baseSource!==s.sourceModel||p.baseNodes!==s.nodes||p.baseSegments!==s.segments||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch||s.interactionMode!=='edit'||p.receipt?.authority!=='EXPLICIT_RIGID_SPAN_STRAIGHT_CARRIER_ALTERNATIVE')return null;
 const r=p.receipt,src=s.sourceModel,node=s.nodes[r.nodeId];if(!node||JSON.stringify(node.pos)!==JSON.stringify(r.oldPoint))return null;
 return {nodes:{...s.nodes,[r.nodeId]:{...node,pos:r.newPoint}},sourceModel:{...src,cii14GeometryReview:{...src.cii14GeometryReview,rigidSpanReviews:[...(src.cii14GeometryReview.rigidSpanReviews??[]),r]}},history:{past:appendHistory(s.history.past,{nodes:s.nodes,segments:s.segments,sourceModel:src},s.historyLimit),future:[]},repairPreview:null,transformPreview:null};
}
