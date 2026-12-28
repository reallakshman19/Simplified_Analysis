import {solveRigidReduced} from './rigidLinks.js';
import {nextFrictionReference,frictionIncrementWork} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/finiteFriction.js';
import {contactSeed} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/contactWarmStart.js';
import {resolveContactSpecs} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/contactSpecs.js';

// Subdivide only the thermal RHS of a constant-mechanics operating leg.
// Physical references and numerical guesses are distinct and local to this trial.
export function solveThermalSubsteps(problem,span,thermalLift){
 const {nodes,rhs,mechanical,settings}=problem;
 const count=settings.contactSubsteps??1;
 if(!span||count===1)return solveRigidReduced(problem);
 if(thermalLift)throw Error('Cannot substep lifted thermal loads.');
 if(span.to)span.thermal=rhs.map((v,i)=>(v-mechanical[i])/span.to);
 if(!span.thermal)throw Error('Missing thermal load reference.');
 const index=new Map(nodes.map((n,i)=>[n.id,6*i]));
 const local={...settings,stepCache:{factors:new Map(),compliance:{}}};
 const work=new Map();
 let iterations=0,last;
 const trace=[];
 for(let i=1;i<=count;i++){
   const factor=i===count?span.to:span.from+(span.to-span.from)*i/count;
   const load=i===count?rhs:mechanical.map((v,j)=>v+factor*span.thermal[j]);
   const result=solveRigidReduced({...problem,rhs:load,settings:local});
   const c=result.contact;
   iterations+=c.iterations;
   trace.push({factor,iterations:c.iterations,converged:c.converged});
   if(!c.converged||i===count){
     c.substeps=trace;c.substepIterations=iterations;
     c.previousSubstep=last;
     c.priorWorkNmm=Object.fromEntries(work);
     return result;
   }
   const specs=resolveContactSpecs(nodes,local),byId=new Map(specs.map(q=>[q.id,q]));
   local.contacts=c.records.map(q=>{
     const j=index.get(q.nodeId),u=result.u.slice(j,j+3);
     work.set(q.id,(work.get(q.id)??0)+frictionIncrementWork(q));
     return {...byId.get(q.id),referenceDisplacementMm:nextFrictionReference(q,u)};
   });
   last=factor;
   local.contactSeed=settings.contactWarmStart===false?null:contactSeed({results:{contact:c}},local.contacts,byId);
 }
}
