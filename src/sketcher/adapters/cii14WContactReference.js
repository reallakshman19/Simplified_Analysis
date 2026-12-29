import {verifyCii14NativeReview} from '../../core/geometry/adapters/cii14NativeReview.js';
import {exportUnchangedCii14ReviewedExchange} from './cii14ReviewedExchange.js';
import {buildCii14WContactInput} from './cii14WContactReferenceInput.js';
import {ptsIsoDiagnosticInputSha,PTS_ISO_UPSTREAM} from '../../core/ptsIso3d/ptsIso3dApi.js';
export async function previewCii14WContactReference(s,options){
 try{
  exportUnchangedCii14ReviewedExchange(s);
  const src=s.sourceModel,review=src.cii14GeometryReview,native=await verifyCii14NativeReview(src.rawText),records=new Map(src.records.map(r=>[r.id,r]));
  const nodes=Object.entries(s.nodes).map(([id,n])=>({id,point:n.pos,station:n.meta?.sourceNodeId??null})),members=s.segments.map(m=>({id:m.id,startNodeId:m.startNode,endNodeId:m.endNode,type:m.properties.type,element:Number(records.get(m.properties.sourceRecordId)?.raw?.rawAttributes?.['CII-ELEMENT']),sourceRecordId:m.properties.sourceRecordId,arc:m.properties.sourceElbowArc??null}));
  const ref=buildCii14WContactInput({nodes,members,native,materialReview:review.materialReview,contactReview:review.contactLawReview,rigidReview:review.rigidWeightReview,reducerReview:review.reducerReview,options,origin:nodes[0].point});
  return {ok:true,reference:{...ref,schema:'cii14-source-w-contact-reference/v1',inputSha256:await ptsIsoDiagnosticInputSha(ref.input),engine:PTS_ISO_UPSTREAM,engineeringQualified:false,sourceRelease:'BLOCKED'},baseSource:src,baseNodes:s.nodes,baseSegments:s.segments,revision:s.modelRevision};
 }catch(e){return {ok:false,reason:String(e.message??e)};}
}

export async function withPrecisionWContactReference(ref){
 if(ref?.schema!=='cii14-source-w-contact-reference/v1'||ref.solverVariant||await ptsIsoDiagnosticInputSha(ref.input)!==ref.inputSha256)throw Error('Unchanged baseline W contact reference required.');
 const input={...ref.input,baseSettings:{...ref.input.baseSettings,contactRecovery:true,contactMaxIterations:320}};
 return {...ref,input,inputSha256:await ptsIsoDiagnosticInputSha(input),solverVariant:'precision-cold-reference-v2',precisionManifestSha256:'4412269e10726ec55df94f0494ea290953073ba273f09cb8c5628841411144f1'};
}
