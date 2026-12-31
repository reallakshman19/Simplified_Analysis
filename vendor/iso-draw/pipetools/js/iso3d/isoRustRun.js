import {eventScheduleOptions} from './isoRustEventSchedule.js';
import {prepareIsoRustModel} from './isoRustCanonical.js';
import {prepareIsoRustPrior,digestText} from './isoRustPrior.js';
import {canonicalPriorEvidenceJson} from '../../vendor/rust-pipe-stress/pipeStressPriorEvidence.js';
import {solveIsoRustPrepared} from './isoRustEngine.js';
import {projectIsoRustReference} from './isoRustProjection.js';
import {compareIsoRustLegacy} from './isoRustCompare.js';
export async function prepareIsoRustReview(doc,config,options,prior){
 const p=options.source==='PRIOR'?await prepareIsoRustPrior(prior.files,prior.sourcePayload,options.auto)
  :prepareIsoRustModel(doc,config,options.formula);
 if(p.route==='LIVE_REVIEW'&&options.scheduleMode==='EVENT_ALIGNED')p.eventSchedule=eventScheduleOptions(options);
 const key=await digestText(canonicalPriorEvidenceJson(p.eventSchedule?{spec:p.spec,eventSchedule:p.eventSchedule}:p.spec));
 return {p,key,summary:{route:p.route,formula:p.spec.referenceCase.formula,nodes:p.nodeIds.length,members:p.sourceMemberIds.length,
  elasticChildren:p.spec.elements.length,supports:p.supportIds.length,massKg:p.massKg,priorFractions:p.spec.referenceCase.loadFractions??null,
  inputSha256:p.inventory?.inputSha256??null,eventSchedule:p.eventSchedule??null,warnings:p.warnings??[]}};
}
export async function runIsoRustReference(doc,config,request){
 const {p,key}=await prepareIsoRustReview(doc,config,request.options,request.prior);
 if(request.reviewKey!==key||request.reviewed!==true)throw Error('Rust cold reference HOLD · current canonical inputs were not explicitly reviewed');
 const r=await solveIsoRustPrepared(p);
 const warnings=[...(p.warnings??[]),...(r.warnings??[])];
 const {projected,signed}=projectIsoRustReference({...p,warnings},r.result);
 const comparison=request.options.engine==='COMPARE'?await compareIsoRustLegacy(p,r.result,signed):null;
 return {out:{ok:true,solverId:projected.solverId,status:projected.status,raw:null,
   ...(p.readiness?{readiness:p.readiness}:{}),
   rustReference:{receipt:r.receipt,signed,massKg:p.massKg,route:p.route,engineVersion:r.engineVersion,wasmSha256:r.wasmSha256,inputSha256:r.inputSha256,comparison,scheduleReceipt:r.scheduleReceipt??null,warnings},
   warnings},projected,cases:null};
}
