import {verifyCii14NativeReview} from './cii14NativeReview.js';
import {nativeAnchorGroup} from './ciiAnchorGroupReview.js';
import {reviewConsumedCarriers,matchConsumedCarrierReceipts,verifyCii14ConsumedCarrierArchive} from './ciiConsumedCarrierReview.js';
import {verifyCii14AnchorGroupArchive} from './ciiAnchorGroupReview.js';
import {verifyCii14ExactBendGroupArchive} from './ciiExactBendGroup.js';
import {verifyCii14MicroSpanArchive} from './ciiMicroSpanReview.js';
import {verifyCii14ReducerArchive} from './ciiReducerReview.js';
import {verifyCii14ContactLawArchive} from './ciiContactLawReview.js';
import {verifyCii14MaterialArchive} from './ciiMaterialReview.js';
import {verifyCii14RigidSpanArchive} from './ciiRigidSpanRepair.js';
import {buildCii14BilinearWReferenceInput} from './ciiBilinearWReferenceInput.js';
import {ciiPeerInputSha} from './ciiWhPeerInput.js';
import {stableJson} from './ciiReviewCustody.js';
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
export async function previewCii14BilinearWReference(doc,options,loadMaterialPack){
 try{
  const r=doc.cii14SourceReview,base=doc.sourceTopologyBaseline??doc.sourceMap;
  need(r?.consumedCarrierReview&&r.anchorGroupReview&&r.materialReview&&r.contactLawReview&&r.reducerReview&&r.exactBendGroup,'Complete source material, bends, carrier, rigid, reducer, and anchor reviews first.');
  need(stableJson(base.nodes)===stableJson(doc.nodes)&&stableJson(base.segments)===stableJson(doc.segments),'Working geometry differs from reviewed source baseline.');
  await verifyCii14ExactBendGroupArchive(doc);verifyCii14MicroSpanArchive(doc);await verifyCii14RigidSpanArchive(doc);await verifyCii14ReducerArchive(doc);await verifyCii14ContactLawArchive(doc);await verifyCii14MaterialArchive(doc,loadMaterialPack);await verifyCii14AnchorGroupArchive(doc);await verifyCii14ConsumedCarrierArchive(doc);
  const native=await verifyCii14NativeReview(r.rawText),records=new Map(doc.sourceMap.graph.components.map(c=>[c.id,c.rawAttributes])),nodes=doc.nodes.map(x=>({id:x.id,station:x.meta?.ciiStationId,point:[x.x,x.y,x.z]})),members=doc.segments.map(m=>({id:m.id,startNodeId:m.startNodeId,endNodeId:m.endNodeId,type:m.type,element:Number(records.get(m.meta.sourceComponentId)?.['CII-ELEMENT']),sourceRecordId:m.meta.sourceComponentId,arc:m.meta.arc?{center:m.meta.arc.centerMm,radius:m.meta.bendRadiusMm,sweep:m.meta.arc.sweepRad}:null}));
  const anchorReference=nativeAnchorGroup(native,nodes,{confirmed:options.confirmed,idealNativeRigidSentinel:options.idealNativeRigidSentinel}),consumed=reviewConsumedCarriers(native,nodes,members,r.materialReview,{confirmed:options.confirmed,chainPlans:r.exactBendGroup.chainPlans,nativeStations:r.exactBendGroup.nativeStations});
  need(anchorReference.ok&&stableJson(anchorReference.receipt)===stableJson(r.anchorGroupReview)&&consumed.ok&&matchConsumedCarrierReceipts(consumed.receipt,r.consumedCarrierReview),'Source anchor or consumed carrier witness differs.');
  const ref=buildCii14BilinearWReferenceInput({nodes,members,native,materialReview:r.materialReview,contactReview:r.contactLawReview,rigidReview:{rows:r.rigidReviews},reducerReview:r.reducerReview,anchorReference,consumed,options,origin:nodes[0].point});
  return {ok:true,reference:{...ref,schema:'cii14-W-monotonic-source-reference/v1',inputSha256:await ciiPeerInputSha(ref.input),engineeringQualified:false,sourceRelease:'BLOCKED'},doc};
 }catch(e){return {ok:false,message:String(e.message??e)};}
}
