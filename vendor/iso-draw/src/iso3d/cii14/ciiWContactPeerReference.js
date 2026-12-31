import {verifyCii14NativeReview} from './cii14NativeReview.js';
import {verifyCii14ReducerArchive} from './ciiReducerReview.js';
import {verifyCii14ContactLawArchive} from './ciiContactLawReview.js';
import {verifyCii14ExactBendGroupArchive} from './ciiExactBendGroup.js';
import {verifyCii14RigidSpanArchive} from './ciiRigidSpanRepair.js';
import {verifyCii14MaterialArchive} from './ciiMaterialReview.js';
import {buildCii14WContactInput} from './ciiWContactReferenceInput.js';
import {ciiPeerInputSha} from './ciiWhPeerInput.js';
import {stableJson} from './ciiReviewCustody.js';
const need=(ok,msg)=>{if(!ok)throw Error(msg);},dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i])),xyz=n=>[n.x,n.y,n.z];
const finite3=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
export async function previewCiiWContactPeerReference(doc,ref,confirmed,loadMaterialPack){
 try{
  need(confirmed===true&&doc.cii14SourceReview&&ref?.schema==='cii14-source-w-contact-reference/v1'&&ref.sourceRelease==='BLOCKED'&&ref.engineeringQualified===false&&ref.scope==='ACTUAL_SOURCE_GRAVITY_ONLY_CONTACT_REFERENCE','Explicit source-bound W-only reference required.');
  need(ref.engine?.commit==='622edddc88d560f0228f4f19c3757c55ec352f67'&&ref.engine?.vendorTreeSha256==='37c7f7ef00546f8d0939dec6ebabee9925fa12c2784a03d1c889b2cf95cb71ee','Peer baseline solver identity differs.');
  const review=doc.cii14SourceReview,base=doc.sourceTopologyBaseline??doc.sourceMap,raw=await verifyCii14NativeReview(review.rawText);
  need(raw.status==='VERIFIED_ORIGINAL_BYTES'&&raw.sourceSha256===ref.sourceSha256&&stableJson(base.nodes)===stableJson(doc.nodes)&&stableJson(base.segments)===stableJson(doc.segments),'Source hash or reviewed working geometry differs.');
  await verifyCii14ReducerArchive(doc);await verifyCii14ContactLawArchive(doc);await verifyCii14ExactBendGroupArchive(doc);await verifyCii14RigidSpanArchive(doc);await verifyCii14MaterialArchive(doc,loadMaterialPack);
  need(review.exactElbowReviews.length===raw.bends.rows.length&&review.rigidReviews.length===raw.rigids.rows.length&&review.contactLawReview&&review.materialReview&&review.reducerReview,'All original physical/contact/material reviews required.');
  const origin=ref.origin,g=ref.input?.geometry;
  need(finite3(origin)&&g?.unit==='mm'&&g.nodes?.length===doc.nodes.length&&g.segments?.length===doc.segments.length&&g.nodes.length<=1000&&g.segments.length<=2000&&ref.ledger?.length===g.segments.length,'Peer reference geometry counts or bounds differ.');
  const targetById=new Map(g.nodes.map(n=>[n.id,n])),sourceToTarget=new Map(),used=new Set(),nodes=[];
  for(const n of g.nodes){const p=[n.x,n.y,n.z].map((v,i)=>v+origin[i]);need(finite3(p)&&n.restraint==='FREE','Peer node coordinates/restraint invalid.');
   const matches=doc.nodes.filter(q=>dist(xyz(q),p)<=1e-6);need(matches.length===1&&!used.has(matches[0].id),'Peer station not uniquely matched '+n.id);const q=matches[0];used.add(q.id);sourceToTarget.set(q.id,n.id);nodes.push({id:n.id,point:p,station:q.meta?.ciiStationId??null});}
  const srcRecords=new Map(doc.sourceMap.graph.components.map(c=>[c.id,c.rawAttributes])),byId=new Map(g.segments.map(m=>[m.id,m])),memberUsed=new Set(),members=[];
  for(const l of ref.ledger){
   const m=byId.get(l.id),matches=doc.segments.filter(s=>s.meta?.sourceComponentId===l.sourceRecordId&&s.type===l.sourceType&&[l.startNodeId,l.endNodeId].includes(sourceToTarget.get(s.startNodeId))&&[l.startNodeId,l.endNodeId].includes(sourceToTarget.get(s.endNodeId)));
   need(m&&matches.length===1&&!memberUsed.has(matches[0].id)&&targetById.has(l.startNodeId)&&targetById.has(l.endNodeId)&&Number(srcRecords.get(l.sourceRecordId)?.['CII-ELEMENT'])===l.element,'Peer physical member/owner differs '+l.id);
   const s=matches[0];memberUsed.add(s.id);let arc=null;
   if(s.meta?.arc){const a=m.meta?.arc,center=a?.centerMm?.map((x,i)=>x+origin[i]);need(finite3(center)&&dist(center,s.meta.arc.centerMm)<=1e-6&&Math.abs(a.sweepRad-s.meta.arc.sweepRad)<=1e-8&&Math.abs(m.meta.bendRadiusMm-s.meta.bendRadiusMm)<=1e-6,'Source exact physical arc differs '+l.id);arc={center,radius:m.meta.bendRadiusMm,sweep:a.sweepRad};}
   else need(!m.meta?.arc,'Unexpected peer physical arc '+l.id);
   members.push({id:l.id,startNodeId:l.startNodeId,endNodeId:l.endNodeId,type:s.type,element:l.element,sourceRecordId:l.sourceRecordId,arc});
  }
  const expected=buildCii14WContactInput({nodes,members,native:raw,materialReview:review.materialReview,contactReview:review.contactLawReview,rigidReview:review.rigidReviews?{rows:review.rigidReviews}:null,reducerReview:review.reducerReview,options:ref.options,origin});
  if(ref.solverVariant){need(ref.solverVariant==='precision-cold-reference-v2'&&ref.precisionManifestSha256==='4412269e10726ec55df94f0494ea290953073ba273f09cb8c5628841411144f1','Unknown optional reference solver or precision manifest.');Object.assign(expected.input.baseSettings,{contactRecovery:true,contactMaxIterations:320});}
  const sha=await ciiPeerInputSha(ref.input);need(sha===ref.inputSha256,'Peer canonical input digest differs.');
  // Reference coordinates are preserved after source physical match; any remaining
  // computation differences must be floating-point geometry only, never settings.
  need(stableJson(expected.input.baseSettings)===stableJson(ref.input.baseSettings)&&stableJson(expected.input.steps)===stableJson(ref.input.steps)&&stableJson(expected.input.adaptive)===stableJson(ref.input.adaptive)&&stableJson(expected.forest)===stableJson(ref.forest),'Peer contact, loading, history or rigid parent orientation differs.');
  need(expected.input.geometry.segments.every((x,i)=>{const y=ref.input.geometry.segments[i];if(x.id!==y.id||x.startNodeId!==y.startNodeId||x.endNodeId!==y.endNodeId||x.type!==y.type||x.diameter!==y.diameter||x.thickness!==y.thickness||x.material!==y.material)return false;const {arc:a,...m}=x.meta,{arc:b,...n}=y.meta;if(stableJson(m)!==stableJson(n))return false;return !a&&!b||a&&b&&Math.abs(a.sweepRad-b.sweepRad)<=1e-8&&dist(a.centerMm,b.centerMm)<=1e-6&&dist(a.normal,b.normal)<=1e-8;}),'Peer member section/material/mass/arc settings differ.');
  return {ok:true,doc,reference:structuredClone(ref),inputSha256:sha,summary:{nodes:g.nodes.length,members:g.segments.length,contacts:ref.input.baseSettings.contacts.length,positiveFriction:ref.input.baseSettings.contacts.filter(x=>x.frictionCoefficient>0).length,rigidReversals:ref.forest.changes.length}};
 }catch(e){return {ok:false,message:String(e.message??e)};}
}
