import {prepareReviewedStraightSource} from './ptsIndustrialRackSourceHost.js';
import {compileReviewedSourceFriction,verifyFiniteShoeFace} from './ptsReviewedSourceFriction.js';
import {localSolidInputHash as digest} from './ptsNativeLocalSolidReview.js';
import {PTS_ISO_UPSTREAM} from '../../core/ptsIso3d/ptsIso3dApi.js';
import {fromUxmlXml} from '../../core/pcd/pcdApi.js';
import {runInWorker,isCancelled} from './runInWorker.js';
const need=(q,m)=>{if(!q)throw Error(m);},hold=(status,message)=>({status,message,result:null,engineeringQualified:false}),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),finite=Number.isFinite,vec=(x,n)=>Array.isArray(x)&&x.length===n&&x.every(finite),keys=x=>Object.keys(x??{}).sort();
export async function prepareReviewedSourceFriction(state,settings,start){
 const p=await prepareReviewedStraightSource(state,settings);if(p.status!=='READY')return p;
 try{
  const g=fromUxmlXml(p.rawText),source=g.adapter?.isoDocState;
  need(!source?.caseInputs&&!source?.branchReviews?.length,'Original named cases/registry or branch reviews require their separate solver path');
  const nodes=g.anchors.map(a=>({id:a.id,point:a.point,...(a.restraint?{restraint:a.restraint}:{}),meta:a.meta??{}})),members=g.segments.map(s=>({id:s.id,startAnchorId:s.startAnchorId,endAnchorId:s.endAnchorId,type:s.type,diameter:s.diameter,thickness:s.thickness,material:s.material,meta:s.meta??{}})),model={nodes,members},request={model,start,sourceSha256:p.sourceSha256};
  const q=compileReviewedSourceFriction(model,start);return {status:'READY',request,solverInputSha256:await digest(q),snapshot:p.snapshot,rawText:p.rawText,sourceSha256:p.sourceSha256,contacts:q.baseSettings.contacts.length,nodeCount:nodes.length,memberCount:members.length,engineeringQualified:false};
 }catch(e){return hold('NOT_QUALIFIED',e.message);}
}
export async function runReviewedSourceFriction({readState,readEngineeringSettings=()=>null,start,signal,workerFactory,run=runInWorker}){
 const state=readState(),p=await prepareReviewedSourceFriction(state,readEngineeringSettings(),start);if(p.status!=='READY')return p;
 try{
  const sha=await digest(p.request),r=await run('pts-reviewed-source-friction-history',p.request,{signal,workerFactory});if(signal?.aborted)return hold('CANCELLED','Cancelled.');
  const latest=readState();if(latest.analysisRevision!==state.analysisRevision||!p.snapshot.matches(latest,readEngineeringSettings())||latest.archivedSourceSketch?.document?.sourceModel?.rawText!==p.rawText)return hold('STALE','Current source or Calc changed.');
  need(r?.inputSha256===sha&&r.solverInputSha256===p.solverInputSha256&&r.sourceSha256===p.sourceSha256&&same(r.engine,PTS_ISO_UPSTREAM)&&r.engineeringQualified===false&&Array.isArray(r.rejected)&&Array.isArray(r.stages),'Unmatched reviewed source history receipt');
  if(r.status==='HOLD_INCOMPLETE_SOURCE_HISTORY'){need(!r.stages.length,'Rejected physical frames must not be published');return {...r,receipt:{scope:'REVIEWED_ORIGINAL_PTS_SOURCE_FRICTION',calc:p.snapshot.receipt,sourceSha256:p.sourceSha256,inputSha256:sha,solverInputSha256:p.solverInputSha256,engineeringQualified:false}};}
  need(r.status==='CALCULATED_REVIEWED_SOURCE_HISTORY'&&r.last==='OPE'&&r.stages.length===r.acceptedCount&&r.stages.length>=2&&r.stages.some(s=>s.id==='SUS')&&r.stages.at(-1).id==='OPE'&&new Set(r.stages.map(s=>s.id)).size===r.stages.length,'Missing achieved full source history');
  let prev=null,work=0,mech=0,therm=0;const q=compileReviewedSourceFriction(p.request.model,p.request.start),nids=q.geometry.nodes.map(n=>n.id).sort(),mids=q.geometry.segments.map(s=>s.id).sort(),faces=q.baseSettings.contacts;
  for(const s of r.stages){need(s.referenceStep===prev&&finite(s.mechanicalFactor)&&s.mechanicalFactor>=mech&&s.mechanicalFactor<=1&&finite(s.thermalFactor)&&s.thermalFactor>=therm&&s.thermalFactor<=1&&(!s.thermalFactor||s.mechanicalFactor===1)&&finite(s.incrementDissipationNmm)&&s.incrementDissipationNmm>=0&&finite(s.totalDissipationNmm)&&Math.abs(s.totalDissipationNmm-work-s.incrementDissipationNmm)<=1e-7*Math.max(1,s.totalDissipationNmm)&&vec(s.globalEquilibrium,6)&&Math.max(...s.globalEquilibrium.slice(0,3).map(Math.abs))<.001&&Math.max(...s.globalEquilibrium.slice(3).map(Math.abs))<10&&finite(s.contactResidualRatio)&&s.contactResidualRatio<=1&&finite(s.knownMassKg)&&s.knownMassKg>0&&same(keys(s.nodeResults),nids)&&same(keys(s.memberForces),mids)&&Object.values(s.nodeResults).every(n=>vec(n.displacement,6)&&vec(n.reaction,6))&&Object.values(s.memberForces).every(v=>vec(v,12))&&s.faces?.length===faces.length&&faces.every(f=>s.faces.some(x=>x.id===f.id&&x.nodeId===f.nodeId&&finite(x.normalReactionN)&&x.normalReactionN>=0&&vec(x.frictionGlobalN,3)&&Math.hypot(...x.frictionGlobalN)<=f.frictionCoefficient*x.normalReactionN+1e-6&&Math.abs(x.frictionGlobalN[2])<=1e-6&&finite(x.clearanceMm)&&['OPEN','NORMAL','SLIP','STICK'].includes(x.mode)&&(f.normalStiffnessNPerMm==null||verifyFiniteShoeFace(x,f,s.nodeResults[f.nodeId])))),'Unverified physical source result '+s.id);prev=s.id;work=s.totalDissipationNmm;mech=s.mechanicalFactor;therm=s.thermalFactor;}
  need(mech===1&&therm===1&&finite(r.workNmm)&&Math.abs(r.workNmm-work)<=1e-7*Math.max(1,work),'Full source checkpoint missing');
  return {...r,receipt:{scope:'REVIEWED_ORIGINAL_PTS_SOURCE_FRICTION',calc:p.snapshot.receipt,sourceSha256:p.sourceSha256,inputSha256:sha,solverInputSha256:p.solverInputSha256,engineeringQualified:false}};
 }catch(e){return hold(isCancelled(e)?'CANCELLED':'NOT_QUALIFIED',e.message);}
}
