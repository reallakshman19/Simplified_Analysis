import {finite3,near3,validContactFrame,nodeDisplacement,tangent3} from './affineContactCompliance.js';
import {recoverVectorContactCompliance} from './vectorContactCompliance.js';
import {estimateVectorContactLeg} from './vectorContactIntegration.js';
/** A numerical vector Coulomb work estimate for one proven finite,
 * continuously bearing decoupled normal face and affine elastic operator.
 * Reference/work stay isolated until two actual all-contact checks succeed.
 * Return null on any unsupported path or failed refinement/equilibrium;
 * caller retains original fallback. No structural controls are changed. */
export function solveVectorContactPath({previous,mapped,settings,interpolate,solve}){
 const budget=settings.contactMaxIterations??80,tolN=settings.contactToleranceN??1e-6,tolU=settings.contactToleranceMm??1e-7;
 if(!interpolate||!validContactFrame(previous)||!Number.isInteger(budget)||budget<11||!(tolN>0)||!(tolU>0)||mapped.length!==1)return null;
 const c=mapped[0];if(c.bilateral||!(c.normalStiffnessNPerMm>0)||!(c.tangentialStiffnessNPerMm>0)||!(c.frictionCoefficient>0))return null;
 let probes=0;
 const inspect=(at,contacts)=>{if(probes>=budget)return null;probes++;try{return solve(at,contacts);}catch{return null;}};
 try{
  const C=recoverVectorContactCompliance({contact:c,previous,interpolate,inspect,tolN,tolU});
  if(!C)return null;
  const estimate=estimateVectorContactLeg(C,tolN,tolU);if(!estimate)return null;
  const {path,levels,comparisons}=estimate,verifiedEquilibria=[];
  let final,refs;
  for(const s of [path.mid,path.end]){
   const mapped=[{...c,referenceDisplacementMm:C.globalP(s.p)}];
   const frame=inspect(interpolate(s.fraction),mapped);
   if(!validContactFrame(frame)||frame.results.contact.records.length!==1)return null;
   const q=frame.results.contact.records[0],u=nodeDisplacement(frame,c);
   if(q.id!==c.id||!q.active||!finite3(u)||!finite3(q.plasticReferenceMm)||
      Math.abs(C.normal(s.fraction)-q.normalReactionN)>tolN||
      !near3(q.frictionGlobalN,C.globalF(s.f),tolN)||!near3(u,C.fullDisplacement(s.fraction,s.f),tolU)||
      !near3(tangent3(q.plasticReferenceMm,c.normal),C.globalP(s.p),tolU))return null;
   verifiedEquilibria.push({fraction:s.fraction,pathEndpointMode:s.mode,requestedEquilibriumMode:q.mode,status:frame.status,contactConverged:frame.results.contact.converged,normalReactionN:q.normalReactionN,
    frictionGlobalN:q.frictionGlobalN,plasticReferenceMm:q.plasticReferenceMm,displacementMm:u,globalEquilibrium:frame.results.globalEquilibrium});
   final=frame;refs=mapped;
  }
  const receipt={status:'REFINED_FIXED_BEARING_VECTOR_PATH',coverage:'REFINED_VECTOR_COULOMB_FIXED_BEARING',
   workEstimateBasis:'REFINEMENT_CONTROLLED_INCREMENTAL_VECTOR_COULOMB',probeCalls:probes,budget,
   events:[],acceptedEventFrames:[],normalReactionBoundsN:[Math.min(C.normal(0),C.normal(1)),Math.max(C.normal(0),C.normal(1))],
   tangentBasis:C.basis,tangentComplianceMmPerN:C.H,subdivisions:path.subdivisions,
   integrationLevels:levels,refinementComparisons:comparisons,pathEndpointMode:path.end.mode,plasticWorkNmm:path.end.work,
   slipSubsteps:path.slipSubsteps,rotatingSlipSubsteps:path.rotatingSlipSubsteps,verifiedEquilibria,
   scope:'NUMERICAL_ESTIMATE_NOT_EXACT; SINGLE_FINITE_CONTINUOUS_BEARING_DECOUPLED_AFFINE_NORMAL'};
  return {frame:final,mapped:refs,continuousWork:new Map([[c.id,path.end.work]]),eventReceipt:receipt,
   warnings:['Continuous vector Coulomb work is a refinement-controlled numerical estimate, not exact path certification; single decoupled finite bearing remains positive and actual midpoint/requested equilibrium verified.']};
 }catch{return null;}
}
