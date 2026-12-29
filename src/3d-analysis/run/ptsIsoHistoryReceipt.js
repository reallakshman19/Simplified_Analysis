/** SM04: independent projection of accepted and rejected history evidence.
 * Never exposes a rejected/intermediate state as a full-load result.
 * Engine statuses are computational records, NOT engineering approval.
 */
import {PTS_HISTORY_PLAN_SCHEMA,compilePtsAcceptedPrefixReplay,validatePtsHistoryExecutionInput} from './ptsIsoHistoryPlan.js';
import {PTS_ISO_UPSTREAM,PTS_ISO_INPUT_SCHEMA} from '../../core/ptsIso3d/ptsIso3dApi.js';
export const PTS_HISTORY_RECEIPT_SCHEMA='sa-pts-iso-history-receipt/v1';
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const id=v=>typeof v==='string'&&v.length>0;
const factors=r=>({mechanicalFactor:r.mechanicalFactor,thermalFactor:r.thermalFactor});
const equalFactors=(a,b)=>a?.mechanicalFactor===b?.mechanicalFactor&&a?.thermalFactor===b?.thermalFactor;
const goodFactors=r=>finite(r?.mechanicalFactor)&&r.mechanicalFactor>=0&&r.mechanicalFactor<=1&&finite(r?.thermalFactor);
const energyClose=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));
const cleanIssues=issues=>(issues??[]).map(x=>({message:String(x.message??''),...(finite(x.value)?{value:x.value}:{}),...(x.unit?{unit:x.unit}:{})}));
const noFrames=(plan,status,message)=>({schema:PTS_HISTORY_RECEIPT_SCHEMA,status,verified:false,engineeringQualified:false,authority:'DIAGNOSTIC_ONLY_NO_ENGINEERING_RELEASE',issues:[message],acceptedStages:[],trials:[],checkpoints:(plan?.checkpoints??[]).map(x=>({...x,status:'UNAVAILABLE',reason:message})),checkpointFrames:{}});
const reject=message=>{throw Error(message);};
function definitionFor(plan,stageId){
 return plan.request.input.steps.find(s=>s.id===stageId)??plan.request.input.steps.find(s=>s.id===stageId.split('@')[0]);
}
function resolvedStage(plan,entry){
 if(!id(entry?.id)||!goodFactors(entry))reject('Missing history identity or load factors.');
 const def=definitionFor(plan,entry.id);
 if(!def)reject('History stage not bound to the explicit target: '+entry.id);
 if(def.category==='SUSTAINED'&&entry.thermalFactor!==0||def.category==='OPERATING'&&entry.mechanicalFactor!==1)reject('Thermal phase altered mechanical loading or cold phase acquired thermal strain: '+entry.id);
 const min=plan.controls.reverseThermalFactor??0;
 if(entry.thermalFactor<min||entry.thermalFactor>1)reject('Thermal factor lies outside the declared path.');
 // Exact target identities mean exact target factors. An interpolated ID
 // never substitutes for the checkpoint.
 const goal={mechanicalFactor:def.settings.caseMechanicalFactor,thermalFactor:def.settings.caseThermalFactor};
 if(entry.id===def.id&&!equalFactors(entry,goal))reject('Named target has incorrect load factors: '+entry.id);
 if(entry.id!==def.id){
  const suffix=entry.id.slice(def.id.length+1),fraction=Number(suffix);
  if(!/^0\.\d+$/.test(suffix)||!finite(fraction)||fraction<=0||fraction>=1)reject('Malformed adaptive trial identity: '+entry.id);
  const prior=plan.request.input.steps[plan.request.input.steps.indexOf(def)-1]?.settings;
  const k=def.category==='SUSTAINED'?'mechanicalFactor':'thermalFactor';
  const from=k==='mechanicalFactor'?prior?.caseMechanicalFactor??0:prior?.caseThermalFactor??0;
  const expected=from+(goal[k]-from)*fraction;
  const other=k==='mechanicalFactor'?'thermalFactor':'mechanicalFactor';
  if(Math.abs(entry[k]-expected)>1e-12||entry[other]!==goal[other])reject('Adaptive fraction disagrees with the declared target path: '+entry.id);
 }
 return def;
}
function residualRows(row){
 return (row.supports??[]).map(q=>({id:q.id,nodeId:q.nodeId,mode:q.mode,forceResidualN:q.forceResidualN??null,gapResidualMm:q.gapResidualMm??null,
  stickSlipChanges:q.stickSlipChanges??0,bearingChanges:q.bearingChanges??0,slipReversals:q.slipReversals??0,issues:cleanIssues(q.issues)}));
}
const tolerances=plan=>({forceN:plan.controls.forceToleranceN,gapMm:plan.controls.gapToleranceMm,maxIterations:plan.controls.maxIterations});
function trialSummary(row,attempt){
 return {id:row.id,referenceStep:row.referenceStep??null,...factors(row),accepted:row.accepted,
  disposition:row.accepted?'ACCEPTED_NUMERICAL_INCREMENT':'REJECTED_DIAGNOSTIC_ONLY',
  start:row.start??null,iterations:row.iterations??null,linearSolves:row.linearSolves??null,
  governing:row.governing??null,counts:row.counts??null,supports:residualRows(row),numericalTrials:(row.trials??[]).map(t=>({warm:Boolean(t.warm),iterations:t.iterations,converged:t.converged})),
  substeps:(row.substeps??[]).map(t=>({factor:t.factor,iterations:t.iterations,converged:t.converged})),
  stop:attempt?.stop??null,error:row.error??null};
}
/** Project engine output while cross-checking accepted row order, predecessor
 * references, exact load factors, cutback chronology, and accepted work.
 * Raw trial frames are never returned. Only accepted, exact, calculated
 * full checkpoints with no over-tolerance contact residuals have frames.
 */
export function projectPtsHistoryReceipt(plan,engineResult){
 try{
  if(plan?.schema!==PTS_HISTORY_PLAN_SCHEMA||engineResult?.methodId!=='QUASISTATIC_COULOMB_HISTORY'||!Array.isArray(plan.checkpoints))reject('Missing history plan or result identity.');
  const r=engineResult.results;
  if(!r||!Array.isArray(r.steps)||!Array.isArray(r.convergence)||!Array.isArray(r.stageFactors)||r.stageFactors.length!==r.steps.length||!Array.isArray(r.attempts))reject('History result lacks the complete stage/trial evidence.');
  const accepted=[],allStageIds=new Set(),stageById=new Map(),limits=tolerances(plan);
  let last=null,work=0,failed=false;
  for(const [index,step] of r.steps.entries()){
   const f=r.stageFactors[index],entry={id:step.id,...factors(f)};
   resolvedStage(plan,entry);
   if(allStageIds.has(step.id)||failed||step.referenceStep!==last)reject('Invalid stage order or rejected predecessor: '+step.id);
   allStageIds.add(step.id);
   const numerical=Boolean(step.frame?.results?.contact?.converged&&step.frame?.status!=='UNDEFINED');
   const engineConverged=step.frame?.results?.contactConverged;
   if(numerical&&engineConverged!==true)reject('Conflicting contact convergence evidence: '+step.id);
   if(numerical){
    if(step.frame.results.caseMechanicalFactor!==f.mechanicalFactor||step.frame.results.caseThermalFactor!==f.thermalFactor)reject('Accepted frame has incorrect load factors: '+step.id);
    if(!finite(step.incrementDissipationNmm)||step.incrementDissipationNmm<0||!energyClose(step.totalDissipationNmm,work+step.incrementDissipationNmm))reject('Accepted contact work does not reconcile: '+step.id);
    const sum=(step.transitions??[]).reduce((n,t)=>n+(finite(t.incrementalDissipationNmm)&&t.incrementalDissipationNmm>=0?t.incrementalDissipationNmm:NaN),0);
    if(!energyClose(sum,step.incrementDissipationNmm))reject('Contact transition work does not reconcile: '+step.id);
    work=step.totalDissipationNmm;last=step.id;
    accepted.push({...entry,referenceStep:step.referenceStep,status:step.status,incrementDissipationNmm:step.incrementDissipationNmm,totalDissipationNmm:work,transitions:structuredClone(step.transitions??[])});
    stageById.set(step.id,step);
   }else{
    if(step.incrementDissipationNmm!=null||step.totalDissipationNmm!=null)reject('Rejected result contains accepted work: '+step.id);
    failed=true;
   }
  }
  if((r.lastConvergedStep??null)!==last||!energyClose(r.totalDissipationNmm,work))reject('Last accepted checkpoint or aggregate work disagrees with accepted stage evidence.');
  let cursor=0,previous=null,ai=0,definitionCursor=0,previousRejected=null;
  const trials=[],rowsByAcceptedId=new Map();
  for(const row of r.convergence){
   const def=resolvedStage(plan,row);
   if(def!==plan.request.input.steps[definitionCursor])reject('History skipped or reordered a planned target: '+row.id);
   if(typeof row.accepted!=='boolean'||row.referenceStep!==previous)reject('Rejected trial replaced the physical reference: '+row.id);
   if(previousRejected){
    const key=def.category==='SUSTAINED'?'mechanicalFactor':'thermalFactor';
    const reference=cursor?accepted[cursor-1][key]:0;
    if(!(Math.abs(row[key]-reference)<Math.abs(previousRejected[key]-reference)))reject('Rejected adaptive trial did not cut back toward the last accepted state: '+row.id);
   }
   previousRejected=row.accepted?null:row;
   const a=r.attempts[ai];
   const match=a&&a.id===row.id&&a.referenceStep===row.referenceStep&&equalFactors(a,row)&&a.converged===row.accepted;
   if(match)ai++;
   if(row.accepted){
    const stage=accepted[cursor++];
    if(!stage||stage.id!==row.id||!equalFactors(stage,row))reject('Convergence acceptance does not match the returned physical stage: '+row.id);
    rowsByAcceptedId.set(row.id,row);previous=row.id;if(row.id===def.id)definitionCursor++;
   }
   for(const t of row.trials??[])if(!Number.isInteger(t.iterations)||t.iterations<0||t.iterations>limits.maxIterations)reject('Trial iteration budget exceeded: '+row.id);
   // Total iteration count for thermal substeps may exceed the per-increment
   // budget. Every individual substep and numerical attempt must still fit.
   for(const t of row.substeps??[])if(!Number.isInteger(t.iterations)||t.iterations<0||t.iterations>limits.maxIterations)reject('Thermal substep iteration budget exceeded: '+row.id);
   if(!row.substeps?.length&&row.iterations!=null&&(!Number.isInteger(row.iterations)||row.iterations<0||row.iterations>limits.maxIterations))reject('Contact iteration budget exceeded: '+row.id);
   if(!plan.controls.warmStart&&(row.trials??[]).some(t=>t.warm))reject('Warm predictor used despite explicit cold option: '+row.id);
   trials.push(trialSummary(row,match?a:null));
  }
  if(cursor!==accepted.length||ai!==r.attempts.length||previous!==last)reject('Convergence/attempt history is incomplete.');
  const withinResiduals=row=>Array.isArray(row?.supports)&&row.supports.length>0&&row.supports.every(q=>finite(q.forceResidualN)&&finite(q.gapResidualMm)&&q.forceResidualN<=limits.forceN&&q.gapResidualMm<=limits.gapMm);
  let usablePrefix=true;
  const acceptedById=new Map();
  for(const stage of accepted){
   const original=stageById.get(stage.id),row=rowsByAcceptedId.get(stage.id);
   usablePrefix&&=original.status==='CALCULATED'&&original.frame.status==='CALCULATED'&&withinResiduals(row)&&!row.supports.some(q=>(q.issues??[]).some(i=>/indeterminate/i.test(i.message)));
   stage.usableForReplay=usablePrefix;acceptedById.set(stage.id,stage);
  }
  const checkpointFrames={},checkpoints=plan.checkpoints.map(target=>{
   const s=stageById.get(target.id),row=rowsByAcceptedId.get(target.id);
   if(!s||!row)return {...target,status:'UNAVAILABLE',reason:'Exact checkpoint was not accepted; intermediate/rejected state withheld.'};
   if(s.status!=='CALCULATED'||s.frame.status!=='CALCULATED')return {...target,status:'UNAVAILABLE',reason:'Checkpoint was a numerically accepted but incomplete frame.'};
   if(!acceptedById.get(target.id)?.usableForReplay)
    return {...target,status:'REVIEW',reason:'Checkpoint or an earlier accepted increment is incomplete, indeterminate, or exceeds the explicit contact residual limits.'};
   checkpointFrames[target.id]=s.frame;
   return {...target,status:'CALCULATED_DIAGNOSTIC',reason:null};
  });
  const all=checkpoints.every(x=>x.status==='CALCULATED_DIAGNOSTIC');
  if(engineResult.status==='CALCULATED'&&definitionCursor!==plan.request.input.steps.length)reject('Engine completed without all required explicit targets.');
  if(engineResult.status==='CALCULATED'&&!all&&plan.mode!=='ACCEPTED_PREFIX_REPLAY'&&checkpoints.some(c=>!stageById.has(c.id)))reject('Engine completed without all required target identities.');
  return {schema:PTS_HISTORY_RECEIPT_SCHEMA,status:all?'COMPLETE_DIAGNOSTIC':accepted.length?'PARTIAL_DIAGNOSTIC':'NO_ACCEPTED_HISTORY',workerStatus:engineResult.status,
   verified:true,historyMode:plan.mode,engineeringQualified:false,authority:'DIAGNOSTIC_ONLY_NO_ENGINEERING_RELEASE',controls:structuredClone(plan.controls),limits,
   issues:[],warnings:[...(engineResult.warnings??[])],lastAcceptedStep:last,totalAcceptedDissipationNmm:work,
   acceptedStages:accepted,trials,checkpoints,checkpointFrames};
 }catch(e){return noFrames(plan,'INVALID_RECEIPT',String(e?.message??e));}
}

export function replayAcceptedPtsHistory(plan,engineResult){
 const receipt=projectPtsHistoryReceipt(plan,engineResult);
 return compilePtsAcceptedPrefixReplay(plan,receipt);
}
function sorted(value){return Array.isArray(value)?value.map(sorted):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,sorted(value[k])])):value;}
async function requestSha(request){
 const bytes=new TextEncoder().encode(JSON.stringify(sorted(request)));
 return [...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
}
/** Host runner hook. isCurrent must be the actual source+revision gate, not
 * an approval flag stored in JSON. Never publish/mutate any native panes.
 * A verified worker receipt binds exact request bytes and declared scope. */
export async function runPtsHistoryDiagnostic({plan,isCurrent,invoke,signal}){
 if(typeof isCurrent!=='function'||typeof invoke!=='function')return noFrames(plan,'HOLD','An active model authority gate and explicit worker invocation are required.');
 if(signal?.aborted)return noFrames(plan,'CANCELLED','History diagnostic cancelled.');
 let captured=plan;
 try{
  if(!isCurrent())return noFrames(plan,'HOLD','Original source or live input requires review.');
  captured=structuredClone(plan);
  if(captured?.schema!==PTS_HISTORY_PLAN_SCHEMA||captured.request?.schema!==PTS_ISO_INPUT_SCHEMA||captured.request?.methodId!=='contact-history')return noFrames(captured,'HOLD','Invalid explicit history plan or method.');
  const issues=validatePtsHistoryExecutionInput(captured.request.input);
  if(issues.length)return noFrames(captured,'HOLD',issues.join(' '));
  const hash=await requestSha(captured.request);
  if(signal?.aborted)return noFrames(captured,'CANCELLED','History diagnostic cancelled.');
  if(!isCurrent())return noFrames(captured,'STALE','History input changed before worker start.');
  const result=await invoke(captured.request,{signal});
  if(signal?.aborted)return noFrames(captured,'CANCELLED','History diagnostic cancelled.');
  if(!isCurrent())return noFrames(captured,'STALE','History input changed before the result could be accepted.');
  const receipt=result?.receipt;
  if(receipt?.inputSha256!==hash||receipt?.schema!=='sa-pts-iso-receipt/v1'||receipt?.methodId!=='contact-history'||
   receipt?.engine?.commit!==PTS_ISO_UPSTREAM.commit||receipt?.engine?.tree!==PTS_ISO_UPSTREAM.tree||
   receipt?.authority!=='DIAGNOSTIC_ONLY_NO_ENGINEERING_RELEASE'||result?.engineeringQualified!==false||!result.result||
   receipt.status!==result.result.status||JSON.stringify(sorted(receipt.scope))!==JSON.stringify(sorted(captured.request.scope)))
   return noFrames(captured,'INVALID_RECEIPT','Worker receipt does not match the exact diagnostic input, scope, method or engine pin.');
  return {...projectPtsHistoryReceipt(captured,result.result),workerReceipt:result.receipt};
 }catch(e){return noFrames(captured,e?.name==='AbortError'?'CANCELLED':'HOLD',String(e?.message??e));}
}
