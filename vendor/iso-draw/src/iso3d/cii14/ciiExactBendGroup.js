import {planNativeBendChain} from './ciiNativeBendChain.js';
// Explicit alternative to sequential import cutbacks. Build original point
// topology, then apply exact native radii as one atomic reviewed group.
import {buildExternalUxmlDoc} from '../isoUxmlExternalAdapter.js';
import {exactCiiCircularTangent} from './ciiExactCircularTangent.js';
import {stableJson} from './ciiReviewCustody.js';
import {pushIsoHistory} from '../isoRouteModel.js';
import {verifyCii14NativeReview} from './cii14NativeReview.js';
const fail=error=>({ok:false,error}),sub=(a,b)=>a.map((v,i)=>v-b[i]),mag=v=>Math.hypot(...v),dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=v=>v.map(x=>x/mag(v)),dist=(a,b)=>mag(sub(a,b)),xyz=n=>[n.x,n.y,n.z];
const point=p=>Array.isArray(p)?p:[p.x,p.y,p.z];
function rawDoc(doc){return buildExternalUxmlDoc(doc.sourceMap.graph,{scale:1,readPt:p=>p?point(p):null,maxSeqFrom:(rows,prefix)=>Math.max(0,...rows.map(x=>+String(x.id).replace(prefix,'' )||0))+1,schemaName:doc.schema,axesStated:true,skipPointElbows:true});}
const protectedNode=n=>!!(n.restraint&&n.restraint!=='FREE')||!!n.meta?.isoSupport||!!n.meta?.contacts?.length||!!Object.keys(n.meta?.springs??{}).length||!!n.meta?.manualLock;
export async function previewCii14ExactBendGroup(doc,selected,{rounding=false,retainNativeStations=false,chainRequests=[]}={}){
 if(!doc.cii14SourceReview||!Array.isArray(selected)||!selected.length||new Set(selected).size!==selected.length)return fail('Select unique original bends.');
 if(doc.cii14SourceReview.exactBendGroup||doc.cii14SourceReview.rigidReviews.length||doc.cii14SourceReview.exactElbowReviews.length||doc.cii14SourceReview.rigidSpanReviews?.length||stableJson(doc.nodes)!==stableJson(doc.sourceMap.nodes)||stableJson(doc.segments)!==stableJson(doc.sourceMap.segments))return fail('Start from original imported geometry; review exact bend group before other geometry or rigid-weight changes.');
 const native=await verifyCii14NativeReview(doc.cii14SourceReview.rawText);
 if(native.status!=='VERIFIED_ORIGINAL_BYTES')return fail('Original native source not verified.');
 const graph=doc.sourceMap.graph,base=rawDoc(doc),chainPlans=[],changed=new Set();
 const stationRows=base.nodes.filter(n=>/^\d+$/.test(String(n.meta?.ciiStationId??''))).map(n=>({station:Number(n.meta.ciiStationId),point:xyz(n),protected:protectedNode(n)}));
 for(const request of chainRequests){
  const plan=planNativeBendChain(native,stationRows,request.element,request.side,request.toleranceMm);if(!plan.ok)return fail(plan.reason);
  const terminal=base.segments.filter(m=>Number(graph.components.find(c=>c.id===m.meta?.sourceComponentId)?.rawAttributes?.['CII-ELEMENT'])===plan.tail.element);
  if(terminal.length!==1||terminal[0].type!=='PIPE'||terminal[0].meta?.manualLock)return fail('Native chain terminal is not an exact editable straight pipe.');
  const component=graph.components.find(c=>Number(c.rawAttributes?.['CII-ELEMENT'])===plan.element&&c.rawAttributes?.['CII-ELEMENT-TYPE']==='BEND');
  if(!component||!selected.includes(component.id)||chainPlans.some(x=>x.element===plan.element))return fail('Chain-corrected bend is not uniquely selected.');
  for(const move of plan.moves){if(changed.has(move.station))return fail('Native chain alternatives overlap.');const matches=base.nodes.filter(n=>Number(n.meta?.ciiStationId)===move.station);if(matches.length!==1)return fail('Original chain station not unique.');const n=matches[0];[n.x,n.y,n.z]=move.newPoint;changed.add(move.station);}
  chainPlans.push(plan);
 }
 const nodes=new Map(base.nodes.map(n=>[n.id,n])),records=new Map(graph.components.map(c=>[c.id,c])),anchors=new Map(graph.anchors.map(a=>[a.id,a])),owners=new Map(base.segments.map(s=>[s.id,records.get(s.meta?.sourceComponentId)])),cuts=new Map(),next=new Map(nodes),plans=[],roundingMoves=[],nativeStations=[],chosen=new Set(selected);
 const stationEvidence=station=>[...native.rows.filter(x=>x.node===Number(station)||x.cnode===Number(station)).map(x=>({kind:'RESTRAINT',line:x.line,node:x.node,cnode:x.cnode})),...(native.forces?.rows??[]).filter(x=>x.node===Number(station)).map(x=>({kind:'FORCE',line:x.line,node:x.node})),...(native.displacements?.rows??[]).filter(x=>x.node===Number(station)).map(x=>({kind:'DISPLACEMENT',line:x.line,node:x.node})),...(native.misc?.hangers??[]).filter(x=>x.node===Number(station)).map(x=>({kind:'HANGER',line:x.sourceLine??x.line??null,node:x.node}))];
 const hasAnchor=station=>native.geometry.anchors.some(r=>r.node===Number(station));
 const selectedCorners=new Set(graph.components.filter(c=>chosen.has(c.id)).map(c=>String(c.rawAttributes?.['CII-TO-NODE'])));
 let seq=base.nextNodeSeq,segSeq=base.nextSegSeq;
 for(const id of selected){
  const c=records.get(id),a=c?.rawAttributes??{},element=Number(a['CII-ELEMENT']),bend=native.bends.rows.find(r=>r.element===element),station=String(a['CII-TO-NODE']),ports=Object.fromEntries((c?.anchorIds??[]).map(k=>[anchors.get(k)?.role,anchors.get(k)?.point?point(anchors.get(k).point):null]));
  const match=base.nodes.filter(n=>String(n.meta?.ciiStationId)===station),corner=match[0];if(!bend||match.length!==1||!ports.CP||!ports.EP1||!ports.EP2||dist(xyz(corner),ports.CP)>1e-6)return fail('Original bend corner or ports not unique: '+id);
  const evidence=stationEvidence(station);
  if(protectedNode(corner)||hasAnchor(station)||(evidence.length&&!retainNativeStations))return fail('Protected bend corner requires distinct source-backed far-tangent review: '+id);
  const legs=base.segments.filter(s=>[s.startNodeId,s.endNodeId].includes(corner.id));
  const before=legs.filter(s=>Number(owners.get(s.id)?.rawAttributes?.['CII-ELEMENT'])===element),after=legs.filter(s=>String(owners.get(s.id)?.rawAttributes?.['CII-FROM-NODE'])===station&&Number(owners.get(s.id)?.rawAttributes?.['CII-ELEMENT'])!==element);
  if(legs.length!==2||before.length!==1||after.length!==1||legs.some(s=>s.type!=='PIPE'||s.meta?.manualLock)||legs[0].diameter!==legs[1].diameter||legs[0].thickness!==legs[1].thickness)return fail('Original two carrier pipes not uniquely matching: '+id);
  const chain=chainPlans.find(x=>x.element===element),arc=exactCiiCircularTangent(chain?.arrival??ports.EP1,chain?.departure??ports.EP2,ports.CP,chain?.angleDegrees??Number(a.ANGLE),bend.radiusMm,legs[0].diameter);
  if(!arc)return fail('Original native circular radius conflicts with tangent ports: '+id);
  const ids=[];
  for(const [index,s] of [before[0],after[0]].entries()){
   const far=nodes.get(s.startNodeId===corner.id?s.endNodeId:s.startNodeId),q=index===0?arc.arrival:arc.departure,v=sub(xyz(far),ports.CP),d=sub(q,ports.CP),L=mag(v),short=L<mag(d)-1e-6;
   const farLegs=base.segments.filter(m=>[m.startNodeId,m.endNodeId].includes(far.id)),stationRows=stationEvidence(far.meta?.ciiStationId),nativeElement=native.geometry.elements.find(e=>e.element===Number(owners.get(s.id)?.rawAttributes?.['CII-ELEMENT'])),nativeLength=nativeElement?mag(nativeElement.deltaMm):Infinity,protectedRounding=stationRows.length>0&&retainNativeStations&&Math.abs(nativeLength-mag(d))<=.002,canRound=short&&rounding&&dist(xyz(far),q)<=.002&&!protectedNode(far)&&!hasAnchor(far.meta?.ciiStationId)&&(!stationRows.length||protectedRounding)&&!selectedCorners.has(String(far.meta?.ciiStationId))&&farLegs.length===2&&farLegs.every(m=>m.type==='PIPE'&&!m.meta?.manualLock);
   if(short&&!canRound||dot(v,d)/(L*mag(d))<1-1e-10)return fail('Native radius does not fit carrier: '+id);
   const reuse=dist(xyz(far),q)<=1e-6||canRound;
   if(reuse&&selectedCorners.has(String(far.meta?.ciiStationId)))return fail('Tangent conflicts with another selected original corner: '+id);
   if(canRound){next.set(far.id,{...far,x:q[0],y:q[1],z:q[2]});roundingMoves.push({recordId:id,nodeId:far.id,station:far.meta?.ciiStationId,before:xyz(far),after:q,correctionMm:dist(xyz(far),q),...(protectedRounding?{nativeStationEvidence:stationRows,nativeCarrierLengthMm:nativeLength,authority:'EXPLICIT_NATIVE_PROTECTED_STATION_ROUNDING_ONLY'}:{})});}
   const keepNative=evidence.length&&retainNativeStations&&index===1&&!reuse,nodeId=reuse?far.id:keepNative?corner.id:'N'+seq++;
   if(!reuse)next.set(nodeId,{...(keepNative?corner:{id:nodeId}),x:q[0],y:q[1],z:q[2],meta:{...(keepNative?corner.meta:{}),fittingKind:'ELBOW_PORT',...(keepNative?{ciiNativeBendStationEvidence:true}:{})}});
   if(evidence.length&&retainNativeStations&&index===1)nativeStations.push({recordId:id,station:Number(station),sourceCorner:ports.CP,farTangent:q,nodeId,aliasOnly:reuse,records:evidence,authority:'NATIVE_BEND_END_STATION_EVIDENCE_ONLY'});
   const cut=cuts.get(s.id)??new Map();cut.set(corner.id,nodeId);cuts.set(s.id,cut);ids.push(nodeId);
  }
  if(ids[1]!==corner.id)next.delete(corner.id);plans.push({id,element,arc,ids,legs,chain});
 }
 const segments=[];
 for(const s of base.segments){const cut=cuts.get(s.id),a=cut?.get(s.startNodeId)??s.startNodeId,b=cut?.get(s.endNodeId)??s.endNodeId;if(!next.has(a)||!next.has(b))return fail('Original carrier endpoint unresolved.');if(a===b)continue;if(dist(xyz(next.get(a)),xyz(next.get(b)))<=1e-6)return fail('Native exact group creates unresolved zero physical pipe span.');segments.push({...s,startNodeId:a,endNodeId:b});}
 const receipts=[];
 for(const p of plans){const s=p.legs[0],id='S'+segSeq++,a=p.arc,normal=unit(cross(a.start,a.end));segments.push({id,type:'ELBOW',startNodeId:p.ids[0],endNodeId:p.ids[1],diameter:s.diameter,thickness:s.thickness,material:s.material,meta:{...s.meta,sourceComponentId:p.id,sourceSegmentId:null,bendRadiusMm:a.radius,c2eMm:a.takeoutMm,arc:{centerMm:a.center,normal,sweepRad:a.sweep},ciiExactTangentReview:true}});
  receipts.push({recordId:p.id,element:p.element,memberId:id,sourceSha256:native.sourceSha256,sourceRadiusMm:a.radius,exactRadiusMm:a.radius,sourceAngleDegrees:a.sourceAngleDegrees,...(p.chain?{nativeBendChain:p.chain}:{}),exactSweepRad:a.sweep,points:p.ids.map((nodeId,i)=>({nodeId,after:i?a.departure:a.arrival,correctionMm:a.portCorrectionMm[i]})),roundingStationMoves:roundingMoves.filter(x=>x.recordId===p.id),...(nativeStations.some(x=>x.recordId===p.id)?{nativeBendStation:nativeStations.find(x=>x.recordId===p.id)}:{}),authority:'EXPLICIT_SOURCE_TANGENT_ROUNDING_REVIEW'});
 }
 const nextNodes=[...next.values()],shortSpans=segments.filter(s=>s.type==='PIPE'&&dist(xyz(next.get(s.startNodeId)),xyz(next.get(s.endNodeId)))<=.002).map(s=>({memberId:s.id,lengthMm:dist(xyz(next.get(s.startNodeId)),xyz(next.get(s.endNodeId))),sourceComponentId:s.meta?.sourceComponentId,authority:'RETAINED_DISPLAY_ROUNDING_MICRO_SPAN_HOLD'})),review={schema:'cii14-exact-bend-group/v1',selected,rounding,retainNativeStations,chainRequests,chainPlans,sourceSha256:native.sourceSha256,receipts,roundingMoves,nativeStations,shortSpans,authority:'EXPLICIT_NATIVE_RADIUS_GROUP_REVIEW',analysisRelease:'BLOCKED'};
 return {ok:true,doc,review,nodes:nextNodes,segments,nextNodeSeq:seq,nextSegSeq:segSeq};
}
export function applyCii14ExactBendGroup(doc,p){
 if(!p?.ok||p.doc!==doc||p.review.authority!=='EXPLICIT_NATIVE_RADIUS_GROUP_REVIEW')return null;
 const baseline={...doc.sourceMap,nodes:p.nodes,segments:p.segments};
 return {...doc,nodes:p.nodes,segments:p.segments,nextNodeSeq:p.nextNodeSeq,nextSegSeq:p.nextSegSeq,history:pushIsoHistory(doc).history,sourceTopologyBaseline:baseline,cii14SourceReview:{...doc.cii14SourceReview,exactBendGroup:p.review,exactElbowReviews:p.review.receipts}};
}

export async function verifyCii14ExactBendGroupArchive(doc){
 const saved=doc.cii14SourceReview?.exactBendGroup;if(!saved)return true;
 const {fromIsoUxmlXml}=await import('../isoUxmlCodec.js');const original=fromIsoUxmlXml(doc.cii14SourceReview.rawText),p=await previewCii14ExactBendGroup(original,saved.selected,{rounding:saved.rounding,retainNativeStations:saved.retainNativeStations,chainRequests:saved.chainRequests??[]});
 const sweepEqual=p.ok&&p.review.receipts.length===saved.receipts.length&&p.review.receipts.every((x,i)=>Number.isFinite(saved.receipts[i].exactSweepRad)&&Math.abs(x.exactSweepRad-saved.receipts[i].exactSweepRad)<=8*Number.EPSILON*Math.max(1,Math.abs(x.exactSweepRad)));
 const normalized=r=>({...r,receipts:r.receipts.map(x=>({...x,exactSweepRad:0}))});
 if(!sweepEqual||stableJson(normalized(p.review))!==stableJson(normalized(saved)))throw Error('CII14 exact bend group archive differs from original native radius reconstruction.');
 // Independent later rigid weight metadata may differ but arc/short span geometry must remain exact.
 let expectedDoc=applyCii14ExactBendGroup(original,p);
 const savedMicro=doc.cii14SourceReview.microSpanReviews??[];
 if(savedMicro.length){
  const {previewCii14MicroSpan,applyCii14MicroSpan,matchCiiMicroSpanReceipt}=await import('./ciiMicroSpanReview.js');
  const micro=previewCii14MicroSpan(expectedDoc,savedMicro.map(r=>r.pipeId),true);
  if(!micro.ok||micro.receipts.length!==savedMicro.length||!micro.receipts.every((r,i)=>matchCiiMicroSpanReceipt(r,savedMicro[i],true)))throw Error('CII14 shared tangent review differs from original reconstruction.');
  expectedDoc=applyCii14MicroSpan(expectedDoc,micro);
 }
 const current=new Map(doc.nodes.map(n=>[n.id,n]));
 for(const q of expectedDoc.nodes){const n=current.get(q.id),r=doc.cii14SourceReview.rigidSpanReviews?.find(x=>x.nodeId===q.id&&dist(x.oldPoint,xyz(q))<=1e-6),expected=r?.newPoint??xyz(q);if(!n||dist(expected,xyz(n))>1e-6)throw Error('CII14 reviewed exact bend node differs from archived group.');}
 return true;
}
