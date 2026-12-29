import {runPcdSolver} from '../../core/pcd/pcdApi.js';
import {compareSignedRows} from './projectResults.js';
import {unrotate} from './adapter.js';
import {liveLegacyColdFrame} from './liveLegacyColdFrame.js';

/** Execute the existing repository's kernel on the exact same supported cold physical input.
 * This is a differential, not an equivalence guarantee; no automatic fallback.
 */
export function compareLegacyCold(prepared,projected){
 const {spec,mapping,priorInput}=prepared;
 if(priorInput?.laws?.length)return {status:'HOLD',message:'This baseline legacy kernel does not represent the reviewed bilinear laws; the Rust result is kept separately.'};
 let geometry,baseSettings,outputAxis;
 if(priorInput){geometry=priorInput.geometry;baseSettings=priorInput.baseSettings??priorInput.settings;outputAxis='ORIGINAL';}
 else {
  try{({geometry,baseSettings,outputAxis}=liveLegacyColdFrame(prepared));}catch(e){return {status:'HOLD',message:e.message};}
 }
 const wrenchOk=w=>[['forceResidualN','forceScaleN',1e-4],['momentResidualNmm','momentScaleNmm',1e-2]].every(([risk,scale,abs])=>w?.[risk]?.length===3&&w?.[scale]?.length===3&&w[risk].every((x,i)=>Number.isFinite(x)&&Number.isFinite(w[scale][i])&&w[scale][i]>=0&&Math.abs(x)<=Math.max(abs,1e-6*w[scale][i])));
 const fractions=spec.referenceCase.loadFractions??projected.contactHistory.filter(h=>h.accepted).map(h=>h.fraction);
 const steps=fractions.map((f,i)=>({id:'COLD-'+(i+1),category:'SUSTAINED',settings:{caseMechanicalFactor:f,caseThermalFactor:0}}));
 let run;try{run=runPcdSolver('contact-history',{geometry,baseSettings,steps});}catch(e){return {status:'HOLD',message:'Existing solver failed: '+e.message};}
 const records=run.results?.steps??[],last=records.at(-1),r=last?.frame?.results;
 if(records.length!==steps.length||run.status!=='CALCULATED'||last?.status!=='CALCULATED'||r?.contactConverged!==true||r.caseMechanicalFactor!==1||!wrenchOk(r.equilibriumWrench)||!Number.isFinite(r.freeResidualMax)||Math.abs(r.freeResidualMax)>Math.max(.01,1e-6*prepared.massKg*9.80665))return {status:'HOLD',message:'Existing solver did not produce a complete converged, equilibrated reference; Rust result is not a fallback.',existingStatus:run.status,completedSteps:records.length,requestedSteps:steps.length,warnings:[...(run.warnings??[]),...(last?.warnings??[]),...(last?.frame?.warnings??[])].slice(-15)};
 const rot=v=>outputAxis==='ORIGINAL'?v:unrotate(v,mapping.axis);
 const nodes=Object.fromEntries(Object.entries(r.nodeResults??{}).map(([id,row])=>[id,{displacement_mm:rot(row.displacement.slice(0,3)),reaction_N:rot(row.reaction.slice(0,3)),moment_Nm:rot(row.reaction.slice(3)).map(v=>v/1000)}]));
 if(!Number.isFinite(r.totalMassKg)||Math.abs(r.totalMassKg-prepared.massKg)>1e-7*Math.max(1,prepared.massKg))return {status:'HOLD',message:'Existing solver resolved a different mass basis; a same-input differential cannot be asserted.',existingMassKg:r.totalMassKg,referenceMassKg:prepared.massKg};
 const stresses={};for(const [id,row] of Object.entries(r.elementResults??{})){
   const parent=row.sourceMemberId??id,stress=row.nominalMaxEquivalentStressMPa;
   if(Number.isFinite(stress))stresses[parent]=Math.max(stresses[parent]??0,stress);
 }
 return {...compareSignedRows(projected,nodes,stresses),existingStatus:run.status,existingMassKg:r.totalMassKg,completedSteps:records.length,requestedSteps:steps.length,equilibrium:r.equilibriumWrench};
}
