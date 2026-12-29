import {verifyCii14NativeReview} from '../../core/geometry/adapters/cii14NativeReview.js';
import {nativeAnchorGroup} from './cii14AnchorGroupReview.js';
import {reviewConsumedCarriers,matchConsumedCarrierReceipts} from './cii14ConsumedCarrierReview.js';
import {exportUnchangedCii14ReviewedExchange,parseReviewedGraph} from './cii14ReviewedExchange.js';
import {buildCii14BilinearWReferenceInput} from './cii14BilinearWReferenceInput.js';
import {ptsIsoDiagnosticInputSha} from '../../core/ptsIso3d/ptsIso3dApi.js';
const stable=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
export async function previewCii14BilinearWReference(s,options){
 try{
  // This first checks the entire actual working graph and review witness.
  // Canonical source IDs allow co-located CNode stations to remain distinct.
  const xml=exportUnchangedCii14ReviewedExchange(s),g=parseReviewedGraph(xml),src=s.sourceModel,review=src.cii14GeometryReview;
  need(review?.consumedCarrierReview&&review.anchorGroupReview&&review.materialReview&&review.contactLawReview&&review.reducerReview,'Complete source material, carrier, reducer and anchor reviews and reopen verified exchange.');
  // Source project already verified by exact import; read canonical source IDs
  // rather than assigning a coincident coordinate to the wrong CNode.
  const native=await verifyCii14NativeReview(src.rawText),records=new Map(src.records.map(x=>[x.id,x.raw?.rawAttributes])),nodes=g.anchors.map(x=>({id:x.id,station:x.meta?.ciiStationId,point:x.point})),members=g.segments.map(m=>({id:m.id,startNodeId:m.startAnchorId,endNodeId:m.endAnchorId,type:m.type,element:Number(records.get(m.meta.sourceComponentId)?.['CII-ELEMENT']),sourceRecordId:m.meta.sourceComponentId,arc:m.meta.arc?{center:m.meta.arc.centerMm,radius:m.meta.bendRadiusMm,sweep:m.meta.arc.sweepRad}:null}));
  const anchorReference=nativeAnchorGroup(native,nodes,{confirmed:options.confirmed,idealNativeRigidSentinel:options.idealNativeRigidSentinel}),consumed=reviewConsumedCarriers(native,nodes,members,review.materialReview,{confirmed:options.confirmed,chainPlans:review.fittingReviews.flatMap(x=>x.nativeBendChain?[x.nativeBendChain]:[]),nativeStations:review.fittingReviews.flatMap(x=>x.nativeBendStation?[x.nativeBendStation]:[])});
  need(anchorReference.ok&&stable(anchorReference.receipt)===stable(review.anchorGroupReview)&&consumed.ok&&matchConsumedCarrierReceipts(consumed.receipt,review.consumedCarrierReview),'Canonical anchor or consumed carrier witness differs.');
  const ref=buildCii14BilinearWReferenceInput({nodes,members,native,materialReview:review.materialReview,contactReview:review.contactLawReview,rigidReview:review.rigidWeightReview,reducerReview:review.reducerReview,anchorReference,consumed,options,origin:nodes[0].point});
  return {ok:true,reference:{...ref,schema:'cii14-W-monotonic-source-reference/v1',inputSha256:await ptsIsoDiagnosticInputSha(ref.input),engineeringQualified:false,sourceRelease:'BLOCKED'},baseSource:src,baseNodes:s.nodes,baseSegments:s.segments,revision:s.modelRevision};
 }catch(e){return {ok:false,message:String(e.message??e)};}
}
