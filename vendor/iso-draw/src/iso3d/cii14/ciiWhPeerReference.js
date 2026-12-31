import {verifyCii14NativeReview} from './cii14NativeReview.js';
import {ciiPeerInputSha,readOwnerHangerReport,matchPeerGeometry,matchPeerCase,verifyPeerWhEnvelope} from './ciiWhPeerInput.js';
import {stableJson} from './ciiReviewCustody.js';
import {createIso3dEngine} from '../solvers/isoSolverRegistry.js';
const fail=message=>({ok:false,message});
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
export async function previewCiiWhPeerReference(doc,ref,reportText,confirmed){
 try{
  need(doc.cii14SourceReview&&confirmed===true,'Explicit reviewed ideal W+H peer reference confirmation required.');
  verifyPeerWhEnvelope(ref);
  const native=await verifyCii14NativeReview(doc.cii14SourceReview.rawText);
  need(native.status==='VERIFIED_ORIGINAL_BYTES'&&native.sourceSha256===ref.sourceSha256,'Peer source hash does not match verified original native CII.');
  need(native.memberInputs.status==='NATIVE_FIELDS_REVIEWED'&&native.rigids.status==='NATIVE_FIELDS_REVIEWED'&&native.bends.status==='NATIVE_FIELDS_REVIEWED','Native source inputs unresolved.');
  need((doc.cii14SourceReview.exactElbowReviews??[]).length===native.bends.rows.length&&doc.cii14SourceReview.rigidReviews.length===native.rigids.rows.length,'Complete original physical elbow and dry-weight reviews required.');
  const sourceHash=await ciiPeerInputSha(ref.input);need(sourceHash===ref.inputSha256,'Peer canonical input SHA mismatch.');
  const report=readOwnerHangerReport(reportText),match=matchPeerGeometry(doc,ref,native),support=matchPeerCase(doc,ref,native,match,report);
  need(Math.abs(match.massKg-ref.massKg)<=1e-8*Math.max(1,match.massKg),'Peer total mass differs from independent native mass sum.');
  return {ok:true,doc,reference:structuredClone(ref),reportText,report,summary:{nodes:ref.input.geometry.nodes.length,members:ref.input.geometry.segments.length,massKg:match.massKg,factors:match.factors,...support,inputSha256:sourceHash,sourceSha256:native.sourceSha256}};
 }catch(e){return fail(String(e.message??e));}
}
export async function runCiiWhPeerReference(doc,p){
 if(!p?.ok||p.doc!==doc)return {status:'NOT_QUALIFIED',message:'Stale peer reference; preview again.'};
 const q=await previewCiiWhPeerReference(doc,p.reference,p.reportText,true);
 if(!q.ok||q.summary.inputSha256!==p.summary.inputSha256)return {status:'NOT_QUALIFIED',message:q.message??'Digest changed.'};
 try{
  const r=createIso3dEngine().runSolver('spatial-frame-3d',q.reference.input),v=r.results;
  need(r.status==='CALCULATED'&&v.contactConverged===true&&v.massProperties?.complete,'Source engine did not calculate a complete contact equilibrium.');
  const scale=Math.max(1,q.summary.massKg*9.80665),span=Math.max(1,...q.reference.input.geometry.nodes.map(n=>Math.hypot(n.x,n.y,n.z))),forceTol=scale*1e-6,momentTol=scale*span*1e-6;
  const netZ=Object.values(v.nodeResults).reduce((a,n)=>a+n.reaction[2],0),expectedZ=q.summary.massKg*9.80665-q.report.forceN;
  need(Number.isFinite(v.totalMassKg)&&Math.abs(v.totalMassKg-q.summary.massKg)<=1e-8*Math.max(1,q.summary.massKg)&&Number.isFinite(netZ)&&Math.abs(netZ-expectedZ)<=forceTol&&Array.isArray(v.globalEquilibrium)&&v.globalEquilibrium.length===6&&v.globalEquilibrium.every((x,i)=>Number.isFinite(x)&&Math.abs(x)<=(i<3?forceTol:momentTol))&&Number.isFinite(v.freeResidualMax)&&v.freeResidualMax<=Math.max(.001,forceTol),'Independent source mass, signed force/moment equilibrium or residual failed.');
  const physical={nodeResults:v.nodeResults,componentResults:v.componentResults,contact:v.contact,rigidResults:v.rigidResults,totalMassKg:v.totalMassKg};
  const exact=stableJson(physical)===stableJson(q.reference.physical)&&stableJson(v.globalEquilibrium)===stableJson(q.reference.globalEquilibrium);
  const leaves=x=>x!==null&&typeof x==='object'?Object.values(x).reduce((n,a)=>n+leaves(a),0):1;
  need(exact,'Peer result differs in serialized physical fields; compare before accepting. No production solve release.');
  return {status:'REFERENCE_MATCH_EXACT',inputSha256:q.summary.inputSha256,sourceSha256:q.summary.sourceSha256,matchedLeaves:leaves(physical),massKg:v.totalMassKg,netReactionZ:netZ,globalEquilibrium:v.globalEquilibrium,engineeringQualified:false,sourceRelease:'BLOCKED',physical};
 }catch(e){return {status:'NOT_QUALIFIED',message:String(e.message??e)};}
}
