import {verifyCii14NativeReview} from '../../core/geometry/adapters/cii14NativeReview.js';
import {prepareSourceImport} from '../../core/geometry/adapters/prepareSourceImport.js';
import {parseConstantEffortReport} from './cii14HangerDesignReview.js';
import {appendHistory} from '../commands/historyRetention.js';
const refuse=reason=>({ok:false,reason}),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0),unit=v=>{const l=Math.hypot(...v);return l>0?v.map(x=>x/l):null;};
const negate=v=>v.map(x=>x===0?0:-x);
function transform(native,source,v){
 if(source.sourceFrame?.verticalAxis!=='Z'||(source.appliedOrientation?.projectUpAxis??'Z')!=='Z')return null;
 if(native.upAxis==='Y'&&source.axes?.source?.map==='X,-Z,Y')return [v[0],-v[2]||0,v[1]];
 if(native.upAxis==='Z'&&source.axes?.source?.map==='X,Y,Z')return v.slice();
 return null;
}
// Explicit IDEAL zero-gap benchmark, not an implicit conversion of finite
// stiffness or a general friction-history model. Preserve every native slot.
export function buildNativeIdealRestraints(native,source,nodes,segments,originalNodes){
 if(native.status!=='VERIFIED_ORIGINAL_BYTES'||!native.stiffnessUnits?.toNPerMm)return refuse('Verified native restraint stiffness units required.');
 const rows=[],faces=[],anchors=[],byKey=new Map();
 for(const r of native.rows){
  const [rawNode,rawType,rawK,rawGap,rawMu,rawCnode]=r.raw.map(x=>Number(String(x).replace(/[Dd]/,'E')));
  if(rawNode!==r.node||rawType!==r.type||rawCnode!==0||r.cnode!==0||rawGap!==0||rawMu!==0||rawK*native.stiffnessUnits.toNPerMm<1e10)return refuse('Nonideal, connected, finite or frictional native restraint requires a different reviewed law at station '+r.node+'.');
  if(![1,2,3,4,8,9,13,14,15,16,17,18].includes(r.type))return refuse('Native restraint type '+r.type+' requires separate qualification.');
  const live=Object.entries(nodes).filter(([,n])=>Number(n.meta?.sourceNodeId)===r.node);
  if(live.length!==1)return refuse('Native station '+r.node+' is not uniquely represented.');
  const [nodeId,n]=live[0],original=originalNodes[nodeId];
  const moved=source.cii14GeometryReview.fittingReviews?.find(x=>x.relocatedSupport?.nodeId===nodeId)?.relocatedSupport;
  if(!original||(!same(n.pos,original.pos)&&!(moved&&same(moved.originalCorner,original.pos)&&same(moved.farTangent,n.pos))))return refuse('Restraint station '+r.node+' moved without source-reviewed far tangent.');
  const owner=(n.meta?.uxmlSupportRecords??[]).find(x=>Number(x.attributes?.['CII-NODE'])===r.node&&x.rows?.some(q=>q.ciiRestraintCode===r.type));
  if(!owner)return refuse('Typed source restraint owner is absent at station '+r.node+'.');
  let normal=null,bilateral=false,kind='ANCHOR';
  if(r.type!==1){
   const v=unit(r.cosines);if(!v||Math.abs(Math.hypot(...r.cosines)-1)>1e-6)return refuse('Native direction cosines unqualified at '+r.node+'.');
   normal=transform(native,source,v);if(!normal)return refuse('Native to project axis map unqualified.');
   if([2,3,4,13,14,15,16,17,18].includes(r.type)){
    if(!r.translation||r.translation.status!=='DECLARED_LAW_REVIEW_ONLY')return refuse('Native translation direction unavailable.');
    bilateral=r.translation.direction==='DOUBLE_ACTING';if(r.translation.direction==='NEGATIVE_FREE')normal=negate(normal);
    kind=bilateral?'BILATERAL_TRANSLATION':'ONE_WAY_TRANSLATION';
   }else{
    bilateral=true;kind=r.type===8?'GUIDE':'LINESTOP';
    const incident=segments.filter(s=>s.startNode===nodeId||s.endNode===nodeId).filter(s=>s.properties?.type==='PIPE').map(s=>{const other=nodes[s.startNode===nodeId?s.endNode:s.startNode];return unit(other.pos.map((v,i)=>v-n.pos[i]));});
    if(!incident.length||incident.some(v=>!v||Math.abs(dot(v,normal))>(r.type===8?1e-6:1)||r.type===9&&Math.abs(dot(v,normal))<1-1e-6))return refuse('Native guide/stop direction conflicts with current straight host at '+r.node+'.');
   }
  }else if(!transform(native,source,[1,0,0]))return refuse('Native to project axis map unqualified.');
  const coincident=[...byKey.values()].filter(x=>x.nodeId===nodeId);
  if(coincident.some(x=>(kind==='ANCHOR')!==(x.kind==='ANCHOR')||normal&&x.normal&&Math.abs(dot(normal,x.normal))>1-1e-8&&bilateral!==x.bilateral))return refuse('Overlapping ideal restraint laws require separate resolution at '+r.node+'.');
  const normalKey=normal&&bilateral&&normal.find(v=>Math.abs(v)>1e-10)<0?negate(normal):normal;
  const key=JSON.stringify([nodeId,kind==='ANCHOR'?'ANCHOR':bilateral?'BILATERAL':'ONE_WAY',normalKey]);
  let prior=byKey.get(key);
  if(prior&&(prior.rawType!==r.type||prior.rawK!==rawK))return refuse('Overlapping nonidentical restraints need load-sharing review at '+r.node+'.');
  if(!prior){
   prior={id:'native-restraint:'+r.line,nodeId,rawType:r.type,rawK,sourceLines:[],kind,normal,bilateral};byKey.set(key,prior);
   if(kind==='ANCHOR')anchors.push(nodeId);else faces.push({id:prior.id,nodeId,axis:'CUSTOM',normal,gapMm:0,frictionCoefficient:0,...(bilateral?{bilateral:true}:{})});
  }
  prior.sourceLines.push(r.line);rows.push({line:r.line,station:r.node,nodeId,positionMm:n.pos,type:r.type,rawK,rawUnit:native.stiffnessUnits.label,normal,kind,bilateral,sourceOwner:owner.componentId,mechanicalId:prior.id,duplicate:prior.sourceLines.length>1,relocatedFarTangent:!!moved});
 }
 if(!rows.length||!anchors.length)return refuse('A bounded grounded zero-gap benchmark requires original restraints and anchors.');
 return {ok:true,rows,faces,anchors:[...new Set(anchors)],groups:[...byKey.values()],duplicateCount:rows.length-byKey.size,authority:'EXPLICIT_IDEAL_ZERO_GAP_NO_FRICTION_BENCHMARK'};
}
export async function previewCii14WeightHangerCase(s,confirmed){
 if(!confirmed||s.interactionMode!=='edit')return refuse('Confirm the explicit ideal zero-gap W+H reference basis in Edit mode.');
 const src=s.sourceModel,review=src?.cii14GeometryReview;if(!review||!src.rawText)return refuse('Original CII14 source required.');
 if(review.weightHangerCaseReview)return refuse('Undo the previous W+H review before replacing.');
 const native=await verifyCii14NativeReview(src.rawText);
 if(native.status!=='VERIFIED_ORIGINAL_BYTES')return refuse('Original source integrity failed.');
 if(native.forces.status!=='NATIVE_FIELDS_REVIEWED'||native.displacements.status!=='NATIVE_FIELDS_REVIEWED'||native.forces.rows.length||native.displacements.rows.length)return refuse('This benchmark excludes original external force and imposed-displacement sets.');
 const h=review.hangerDesignReviews??[];
 if(native.misc.hangers?.length!==1||h.length!==1||h[0].sourceSha256!==native.sourceSha256||h[0].kind!=='CONSTANT_EFFORT'||h[0].authority!=='OWNER_CONFIRMED_REPORT_REVIEW_ONLY'||h[0].upAxis!=='Z'||!same(h[0].proposedHForceN,[0,0,h[0].hotLoadN])||!(h[0].hotLoadN>0))return refuse('Exactly one source-bound reviewed constant-effort H load is required.');
 const parsed=typeof h[0].reportText==='string'?parseConstantEffortReport(h[0].reportText):null,reportHash=typeof h[0].reportText==='string'?[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(h[0].reportText)))].map(x=>x.toString(16).padStart(2,'0')).join(''):null;
 if(!parsed?.ok||parsed.station!==h[0].station||parsed.hotLoadN!==h[0].hotLoadN||reportHash!==h[0].reportSha256||native.misc.hangers[0].node!==parsed.station)return refuse('Hanger report receipt is not bound to the native station and original report.');
 let original;try{original=prepareSourceImport('uxml',src.rawText,{verticalAxis:'Z',orientation:src.appliedOrientation??null});}catch{return refuse('Original source geometry unavailable.');}
 const restraints=buildNativeIdealRestraints(native,src,s.nodes,s.segments,original.nodes);if(!restraints.ok)return restraints;
 if(!s.nodes[h[0].nodeId]||!same(s.nodes[h[0].nodeId].pos,original.nodes[h[0].nodeId]?.pos))return refuse('Reviewed hanger station no longer at original physical location.');
 const receipt={schema:'cii14-weight-hanger-case-review/v1',sourceSha256:native.sourceSha256,caseId:'W_PLUS_H_IDEAL_REFERENCE',gravityMmS2:[0,0,-9806.65],hanger:{station:h[0].station,nodeId:h[0].nodeId,forceN:h[0].proposedHForceN,reportSha256:h[0].reportSha256},restraints,excluded:['THERMAL','PRESSURE','EXTERNAL_VECTOR_SETS','CODE_STRESS','FINITE_STIFFNESS_EQUIVALENCE'],authority:'EXPLICIT_OWNER_REVIEWED_MECHANICAL_REFERENCE_INPUT_ONLY',analysisRelease:'BLOCKED'};
 return {ok:true,receipt,baseSource:src,baseNodes:s.nodes,baseSegments:s.segments,revision:s.modelRevision,epoch:s.interactionEpoch};
}
export function commitCii14WeightHangerCase(s,p){
 if(!p?.ok||p.baseSource!==s.sourceModel||p.baseNodes!==s.nodes||p.baseSegments!==s.segments||p.revision!==s.modelRevision||p.epoch!==s.interactionEpoch||s.interactionMode!=='edit'||s.sourceModel.cii14GeometryReview.weightHangerCaseReview||p.receipt?.authority!=='EXPLICIT_OWNER_REVIEWED_MECHANICAL_REFERENCE_INPUT_ONLY')return null;
 return {sourceModel:{...s.sourceModel,cii14GeometryReview:{...s.sourceModel.cii14GeometryReview,weightHangerCaseReview:p.receipt}},history:{past:appendHistory(s.history.past,{nodes:s.nodes,segments:s.segments,sourceModel:s.sourceModel},s.historyLimit),future:[]},repairPreview:null,transformPreview:null};
}
