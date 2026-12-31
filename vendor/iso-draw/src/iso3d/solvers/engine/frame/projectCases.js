import {settingsFor,executeStaticCase} from './caseExecution.js';
import {buildContactPath} from './contactLoadPath.js';
import {solveContactHistoryKernel} from './contactHistory.js';
import {frozenSupportSettings} from './frameCaseInputs.js';
const id=v=>typeof v==='string'&&v.trim().length>0;
export function mergeCaseSettings(base={},patch={}){
 return settingsFor(base,{settings:patch});
}
const full=f=>f?.status==='CALCULATED'&&f.results?.contact?.converged!==false;
function caseSettings(base,c){
 if(!['SUSTAINED','OCCASIONAL','THERMAL_ONLY','OPERATING','HISTORY'].includes(c.kind))throw Error('Unknown load case kind.');
 return settingsFor(base,c);
}
export function solveProjectCases(geometry,project={}){
 const frames=Object.create(null),caseKinds=Object.create(null),warnings=[],base=project.frameSettings??{},history=project.loadHistory??[];
 let path;const deferred=[];
 for(const c of project.cases??[]){
  if(!id(c?.id)||Object.hasOwn(frames,c.id)){warnings.push('Duplicate or missing case ID.');continue;}caseKinds[c.id]=c.kind;
  try{
   const s=caseSettings(base,c);
   if(c.kind==='HISTORY'){
    const ids=history.map(s=>s.id);if(!ids.includes(c.stageId)||new Set(ids).size!==ids.length||Object.keys(c.settings??{}).length)throw Error('History checkpoint missing, duplicate, or has incompatible case overrides.');
    if(!path){const stages=buildContactPath({contactLoadStages:history},{steps:base.contactLoadSteps??12,path:'PROPORTIONAL'});const steps=stages.map((v,i)=>({id:'stage-'+i,settings:{caseMechanicalFactor:v.m,caseThermalFactor:v.t,thermalEnabled:true}}));path={stages,result:solveContactHistoryKernel({geometry,baseSettings:{...base,contactLoadStages:undefined,contactLoadPath:'SINGLE_INCREMENT'},steps})};}
    const at=path.stages.findIndex(v=>v.stageId===c.stageId&&v.checkpoint),step=path.result.results.steps[at];if(!step?.frame)throw Error('Requested history checkpoint not reached.');
    const f=step.frame;frames[c.id]={...f,warnings:[...f.warnings,...path.result.warnings],results:{...f.results,contactHistory:{checkpoints:path.stages.slice(0,at+1).flatMap((v,i)=>v.checkpoint&&path.result.results.steps[i]?.frame?[{id:v.stageId,mechanicalFactor:v.m,thermalFactor:v.t,states:Object.fromEntries(path.result.results.steps[i].transitions.map(t=>[t.id,t.to])),frictionWorkEstimateNmm:path.result.results.steps[i].totalDissipationNmm}]:[])}}};
    continue;
   }
   if(c.operatingReferenceCaseId){if(c.kind!=='SUSTAINED')throw Error('Operating tangent reference is only for sustained redistribution.');frames[c.id]={status:'DEFERRED'};deferred.push({c,s});continue;}
   if(c.continueFromCaseId){const previous=frames[c.continueFromCaseId];if(!full(previous)||!previous.results.restartCheckpoint)throw Error('Earlier complete operating checkpoint unavailable for continuation.');s.contactRestart=previous.results.restartCheckpoint;}
   const f=executeStaticCase(geometry,s);
   if(c.continueFromCaseId){f.results.continuationBasis={previousCaseId:c.continueFromCaseId,method:f.results.contactHistory?.path==='DISCRETE_CONTINUATION'?'DISCRETE_NEW_STIFFNESS_AND_LOAD_VECTOR':'INDEPENDENT_SCREEN_CHECKPOINT_UNAVAILABLE'};}
   frames[c.id]=f;
  }catch(e){frames[c.id]={status:'UNDEFINED',warnings:[e.message]};}
  if(!full(frames[c.id]))warnings.push(c.id+': '+(frames[c.id].warnings??[]).join('; '));
 }
 for(const {c,s} of deferred){
  try{const ref=frames[c.operatingReferenceCaseId],kind=caseKinds[c.operatingReferenceCaseId];const frozen=full(ref)&&['OPERATING','HISTORY'].includes(kind)?frozenSupportSettings(geometry,s,ref):{settings:s,warnings:['Complete operating reference state unavailable.'],usable:false};
   const frame=executeStaticCase(geometry,frozen.settings);frame.results.sustainedBasis={method:frozen.usable?'FROZEN_OPERATING_TANGENT':'INDEPENDENT_SUSTAINED_SCREEN',referenceCaseId:c.operatingReferenceCaseId,states:frozen.settings.frozenContactStates??null};frame.warnings.push(...frozen.warnings);if(!frozen.usable||frozen.partial)frame.status='PARTIAL';frames[c.id]=frame;
  }catch(e){frames[c.id]={status:'UNDEFINED',warnings:[e.message]};}
  if(!full(frames[c.id]))warnings.push(c.id+': '+(frames[c.id].warnings??[]).join('; '));
 }
 return {frames,caseKinds,warnings};
}
