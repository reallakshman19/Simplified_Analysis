import {nextFrictionReference,frictionIncrementWork} from './finiteFriction.js';
import {contactStateMap} from './supportResultProjection.js';
const finite=v=>typeof v==='number'&&Number.isFinite(v);
export function buildContactPath(settings,controls){
  const explicit=settings.contactLoadStages;
  const targets=explicit??(controls.path==='MECHANICAL_THEN_THERMAL'?[{m:1,t:0},{m:1,t:1}]:[{m:1,t:1}]);
  if(!Array.isArray(targets)||!targets.length||targets.length>1000)throw Error('Load history needs 1–1000 explicit stages.');
  let prev={m:0,t:0};const stages=[];
  for(const [i,s] of targets.entries()){
    const m=s.m??s.mechanicalFactor,t=s.t??s.thermalFactor,n=s.steps??controls.steps;
    if(!finite(m)||m<0||!finite(t)||!Number.isInteger(n)||n<1||n>1000)throw Error('Invalid load history stage '+(i+1));
    for(let j=1;j<=n;j++)stages.push({m:prev.m+(m-prev.m)*j/n,t:prev.t+(t-prev.t)*j/n,stageId:s.id??String(i+1),checkpoint:j===n});
    prev={m,t};
  }
  return stages;
}

// Main's stage constructor drives the existing general constraint solver.
// A partial load equilibrium is never reported as a full-target frame.
export function solveGeneralContactPath(problem,settings,specs,step){
 const count=settings.contactLoadSteps??12,maxCuts=settings.contactMaxStepCuts??6,path=settings.contactLoadPath==='SINGLE_INCREMENT'?'PROPORTIONAL':settings.contactLoadPath??'MECHANICAL_THEN_THERMAL';
 if(!Number.isInteger(maxCuts)||maxCuts<0||maxCuts>12)throw Error('Invalid contact step subdivision limit.');
 if(!['PROPORTIONAL','MECHANICAL_THEN_THERMAL'].includes(path))throw Error('Invalid contact load path.');
 const stages=buildContactPath(settings,{steps:count,path}),warnings=[];
 const requested=stages.at(-1);
 const mech=problem.mechanical??problem.rhs,thermal=problem.rhs.map((v,i)=>v-mech[i]),idx=new Map(problem.nodes.map((n,i)=>[n.id,i]));
 const factors=new Map(),trace=[],checkpoints=[],stats={factorizations:0,reusedFactorizations:0,linearSolves:0};let previous=null,target={m:0,t:0},lastAttempt=null,attempts=0,iterations=0,dissipation=0,failed=null,rejected=null;
 const references=()=>specs.map(c=>({...c,referenceDisplacementMm:previous?nextFrictionReference(previous.contact.records.find(p=>p.id===c.id),previous.u.slice(6*idx.get(c.nodeId),6*idx.get(c.nodeId)+3)):c.referenceDisplacementMm}));
 function advance(to,depth){
  attempts++;const mapped=references(),fixed=new Map([...problem.fixed].map(([d,v])=>[d,v*to.m]));
  const overrides={...settings,contacts:mapped,constraints:(settings.constraints??[]).map(c=>({...c,value:(c.value??0)*to.m}))};
  let next;try{next=step({...problem,rhs:mech.map((v,i)=>v*to.m+thermal[i]*to.t),fixed,settings:overrides},factors);}catch(e){failed=e.message;}
  if(next)for(const key of Object.keys(stats))stats[key]+=next.statistics?.[key]??0;
  if(next?.contact.converged){
   iterations+=next.contact.iterations;
   for(const c of next.contact.records){const old=previous?.contact.records.find(p=>p.id===c.id);
    if(old?.mode==='OPEN'&&c.active&&c.frictionLimitN>0)warnings.push(c.id+': recontact reference approximated at previous step; refine load increments.');
    if(c.mode==='SLIP'){const j=idx.get(c.nodeId)*6,ref=mapped.find(s=>s.id===c.id).referenceDisplacementMm;dissipation+=c.tangentialStiffnessNPerMm!=null?frictionIncrementWork(c):Math.max(0,-c.frictionGlobalN.reduce((s,v,i)=>s+v*(next.u[j+i]-ref[i]),0));}
   }
   previous=next;target=to;trace.push({mechanicalFactor:to.m,thermalFactor:to.t,iterations:next.contact.iterations,states:contactStateMap(next.contact.records),sourceStates:Object.fromEntries(next.contact.records.map(c=>[c.id,c.mode]))});
   if(to.checkpoint)checkpoints.push({id:to.stageId,mechanicalFactor:to.m,thermalFactor:to.t,displacement:[...next.u],reaction:[...next.reactions],frictionWorkEstimateNmm:dissipation});
   return true;
  }
  rejected={stage:to,contact:next?.contact};
  if(next){lastAttempt={next,to};iterations+=next.contact.iterations;failed=next.contact.warnings.join('; ')||'Nonconverged contact state.';}
  if(depth>=maxCuts)return false;
  const mid={m:(target.m+to.m)/2,t:(target.t+to.t)/2,stageId:to.stageId};
  if(mid.m===target.m&&mid.t===target.t)return false;
  return advance(mid,depth+1)&&advance(to,depth+1);
 }
 let complete=true;for(const s of stages)if(!advance(s,0)){complete=false;break;}
 const lastAccepted={...target};let basis='CONVERGED_PATH';
 if(!complete){
  if(previous){basis='LAST_CONVERGED_STAGE';}
  else if(lastAttempt){previous=lastAttempt.next;target=lastAttempt.to;basis='UNCONVERGED_FIRST_STAGE';}
  else throw Error('Contact path has no physical equilibrium: '+failed);
  previous={...previous,contact:{...previous.contact,converged:false,warnings:[...previous.contact.warnings,'Contact path incomplete: '+failed+'; '+(basis==='LAST_CONVERGED_STAGE'?'last converged stage retained at its actual load factors.':'first-stage equilibrium iterate retained, contact state not converged.')]}};
 }
 const history={path:settings.contactLoadStages?'EXPLICIT_SEQUENCE':path,requestedSteps:stages.length,acceptedSteps:trace.length,attempts,iterations,frictionWorkEstimateNmm:basis==='UNCONVERGED_FIRST_STAGE'?null:dissipation,mechanicalFactor:target.m,thermalFactor:target.t,lastAcceptedMechanicalFactor:lastAccepted.m,lastAcceptedThermalFactor:lastAccepted.t,requestedMechanicalFactor:requested.m,requestedThermalFactor:requested.t,resultBasis:basis,trace,checkpoints,complete};
 // Keep the rejected trial separate from the last accepted result, including
 // when a later cutback ends in a singularity with no contact records.
 if(!complete)history.failure={reason:failed,...rejected};
 return {...previous,statistics:{...previous.statistics,...stats},contact:{...previous.contact,model:'GENERAL_CONSTRAINT_INCREMENTAL_COULOMB',warnings:[...new Set([...previous.contact.warnings,...warnings])],history}};
}
