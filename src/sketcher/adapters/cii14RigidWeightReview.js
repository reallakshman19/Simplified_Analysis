import {verifyCii14NativeReview} from '../../core/geometry/adapters/cii14NativeReview.js';
import {appendHistory} from '../commands/historyRetention.js';
const refuse=reason=>({ok:false,reason});
// UXML converter rounds weight N to six significant digits. Native CII is the
// authority; ensure matching explicit owner, not an unrelated catalogue mass.
export function nativeRigidWitness(native,source,nodes,segments,row){
 const raw=native.rigids?.rows.find(x=>x.element===row?.element);
 if(!raw)return refuse('Missing original rigid owner.');
 const records=source.records.filter(r=>Number(r.raw?.rawAttributes?.['CII-ELEMENT'])===raw.element&&r.raw?.rawAttributes?.['CII-ELEMENT-TYPE']==='RIGID');
 if(records.length!==1)return refuse('Original rigid owner is absent or ambiguous.');
 const r=records[0],a=r.raw.rawAttributes,w=a['CII-RIGID-WEIGHT-N'];
 if(!Number.isFinite(w)||Math.abs(w-raw.weightN)>(raw.weightN===0?0:.5000001*10**(Math.floor(Math.log10(raw.weightN))-5))||Number(a['CII-RIGID-TYPE'])!==raw.typeCode||Number(a['CII-FROM-NODE'])!==raw.from||Number(a['CII-TO-NODE'])!==raw.to)return refuse('Native rigid source and rounded converter evidence disagree.');
 const members=segments.filter(s=>r.entityIds.includes(s.id));
 if(members.length!==1||!['RIGID','FLANGE','VALVE'].includes(members[0].properties?.type))return refuse('Native rigid owner must retain one exact rigid-axis working member.');
 const s=members[0],n=nodes[s.startNode],m=nodes[s.endNode];
 if(!n||!m||Number(n.meta?.sourceNodeId)!==raw.from||Number(m.meta?.sourceNodeId)!==raw.to)return refuse('Rigid owner working endpoints differ from original source stations.');
 const length=Math.hypot(...n.pos.map((x,i)=>x-m.pos[i]));
 if(Math.abs(length-raw.lengthMm)>.02)return refuse('Rigid span exceeds source display length tolerance.');
 return {ok:true,element:raw.element,record:raw.record,sourceLine:raw.sourceLine,recordId:r.id,memberId:s.id,typeCode:raw.typeCode,converterTypeName:a['CII-RIGID-TYPE-NAME']??null,workingType:s.properties.type,weightN:raw.weightN,dryBodyMassKg:raw.dryBodyMassKg,converterWeightN:w,from:raw.from,to:raw.to,workingLengthMm:length,sourceLengthMm:raw.lengthMm,zeroWeight:raw.zeroWeight};
}
export async function previewCii14RigidWeights(s,confirmed,selection=null){
 if(!confirmed||s.interactionMode!=='edit')return refuse('Confirm the dry body weight basis in Edit mode.');
 const src=s.sourceModel;if(!src?.cii14GeometryReview||!src.rawText)return refuse('Original CII14 envelope required.');
 const native=await verifyCii14NativeReview(src.rawText);
 if(native.status!=='VERIFIED_ORIGINAL_BYTES'||native.rigids.status!=='NATIVE_FIELDS_REVIEWED')return refuse('Original rigid weights not verified.');
 if(!native.rigids.rows.length)return refuse('No native rigid records declared.');
 if(src.cii14GeometryReview.rigidWeightReview)return refuse('Existing review must be undone before replacement.');
 const witnesses=native.rigids.rows.map(r=>{const w=nativeRigidWitness(native,src,s.nodes,s.segments,r);return w.ok?w:{element:r.element,...w};});
 // Full-group review remains the default. Explicit subset preview does not
 // discard or accept mismatched owners, and cannot qualify all-body reference.
 const chosen=selection==='corroborated'?witnesses.filter(r=>r.ok):Array.isArray(selection)?witnesses.filter(r=>selection.includes(r.element)):witnesses;
 if(Array.isArray(selection)&&(new Set(selection).size!==selection.length||chosen.length!==selection.length))return refuse('Selected native rigid owners are not unique and known.');
 if(selection!==null&&selection!=='corroborated'&&!Array.isArray(selection))return refuse('Unknown native rigid review selection.');
 if(!chosen.length)return refuse('No selected corroborated native rigid owners.');
 const bad=chosen.find(x=>!x.ok);if(bad)return refuse('Group review blocked: '+bad.reason);
 const rows=chosen,unreviewed=witnesses.filter(r=>!rows.some(q=>q.element===r.element));
 const receipt={schema:'cii14-dry-rigid-weight-review/v1',sourceSha256:native.sourceSha256,rows,totalWeightN:rows.reduce((a,r)=>a+r.weightN,0),totalDryBodyMassKg:rows.reduce((a,r)=>a+r.dryBodyMassKg,0),authority:'OWNER_REVIEWED_NATIVE_DRY_BODY_WEIGHT_ONLY',analysisRelease:'BLOCKED',...(unreviewed.length?{scope:'SELECTED_NATIVE_RIGID_WEIGHT_ONLY',sourceElements:witnesses.length,unreviewed:unreviewed.map(r=>({element:r.element,reason:r.ok?'NOT_SELECTED':r.reason}))}:{})};
 return {ok:true,receipt,baseSource:src,baseNodes:s.nodes,baseSegments:s.segments,revision:s.modelRevision,epoch:s.interactionEpoch};
}
export function commitCii14RigidWeights(s,p){
 if(!p?.ok||p.baseSource!==s.sourceModel||p.baseNodes!==s.nodes||p.baseSegments!==s.segments||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch||s.interactionMode!=='edit'||s.sourceModel.cii14GeometryReview.rigidWeightReview)return null;
 if(p.receipt?.authority!=='OWNER_REVIEWED_NATIVE_DRY_BODY_WEIGHT_ONLY')return null;
 return {sourceModel:{...s.sourceModel,cii14GeometryReview:{...s.sourceModel.cii14GeometryReview,rigidWeightReview:p.receipt}},history:{past:appendHistory(s.history.past,{nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel},s.historyLimit),future:[]},repairPreview:null,transformPreview:null};
}
