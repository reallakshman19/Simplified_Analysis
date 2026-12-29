import {solveCoulombDisk} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/coulombDisk.js';
import { solveDenseScaled,solveSparseSystem,sparseMultiply } from './sparseLdl.js';
import {frameProduct} from './linearRefinement.js';
import {createReusableFrameSolver} from './reusableFactor.js';
import {resolveContactSpecs} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/contactSpecs.js';
import {contactResiduals} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/contactFailure.js';
import {contactTrialActivity} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/contactTrialActivity.js';
const axes=['x','y','z'], finite=Number.isFinite;
const norm=a=>Math.hypot(...a);

// Axis-aligned unilateral contact. Each bearing has one normal, optional two-axis Coulomb friction.
// Friction is a monotonic, single-increment approximation relative to supplied reference displacement.
export function solveSpatialContact({K,rhs,fixed,spring,nodes,settings,useSparse,factorSession}){
 const product=u=>frameProduct(K,u,useSparse);
 const specs=resolveContactSpecs(nodes,settings);
 const options={sparse:useSparse,pivotTolerance:settings.pivotTolerance??1e-13,cacheSize:settings.factorCacheSize??16};
 const acquired=!specs.length&&factorSession?factorSession.acquire(K,options):null;
 const engine=acquired?.engine??createReusableFrameSolver(K,options),before={...engine.metrics};
 const index=new Map(nodes.map((n,i)=>[n.id,i])), seen=new Set();
 const contacts=specs.map((c,i)=>{
  const node=index.get(c.nodeId),axis=axes.indexOf(c.axis),sign=c.sign??1,gap=c.gapMm??0,mu=c.frictionCoefficient??0;
  if(node==null||axis<0||![1,-1].includes(sign)||!finite(gap)||gap<0||!finite(mu)||mu<0||seen.has(node))throw Error('Invalid or multiple contact normals at '+c.nodeId);
  seen.add(node);
  const d=6*node+axis,t=[0,1,2].filter(j=>j!==axis).map(j=>6*node+j);
  if(fixed.has(d)||spring[d]>0)throw Error('Contact normal conflicts with existing support at '+c.nodeId);
  const ref=c.referenceDisplacementMm??[0,0,0];
  if(!Array.isArray(ref)||ref.length!==3||!ref.every(finite))throw Error('Invalid friction reference on '+c.nodeId);
  return {id:c.id??'contact-'+i,nodeId:c.nodeId,d,t,sign,gap,mu,ref:t.map(j=>ref[j%6]),active:true,mode:mu>0?'STICK':'NORMAL',slip:[0,0]};
 });
 const tolN=settings.contactToleranceN??1e-6,tolU=settings.contactToleranceMm??1e-7,max=settings.contactMaxIterations??80;
 const activity=contactTrialActivity(settings,tolU);
 if(!(tolN>0&&tolU>0&&Number.isInteger(max)&&max>0))throw Error('Invalid contact iteration controls.');
 let last=null,converged=false,iterations=0,error=null;
 for(let iter=0;iter<(contacts.length?max:1);iter++){
  iterations=iter+1;
  const fx=new Map(fixed),load=[...rhs];
  for(const c of contacts)if(c.active){
    fx.set(c.d,-c.sign*c.gap);
    if(c.mode==='STICK')c.t.forEach((d,j)=>{if(!fixed.has(d))fx.set(d,c.ref[j]);});
    if(c.mode==='SLIP')c.t.forEach((d,j)=>{if(!fixed.has(d))load[d]+=c.slip[j];});
  }
  const free=Array.from({length:rhs.length},(_,i)=>i).filter(i=>!fx.has(i));
  let solution;
  try{solution=engine.solve(load,fx,spring);}
  catch(e){if(!contacts.length)throw e;error=e.message;break;}
  const u=solution.u,ku=product(u),constraint=ku.map((v,i)=>v-load[i]+spring[i]*u[i]);
  const reactions=ku.map((v,i)=>fx.has(i)?v-rhs[i]:-spring[i]*u[i]+load[i]-rhs[i]);
  const residual=free.reduce((m,i)=>Math.max(m,Math.abs(constraint[i])),0);
  const records=contacts.map(c=>{
    const normal=c.active?c.sign*constraint[c.d]:0;
    const friction=c.active?c.t.map((d,j)=>fixed.has(d)?0:c.mode==='STICK'?constraint[d]:c.mode==='SLIP'?c.slip[j]:0):[0,0];
    const n=axes.map((_,i)=>i===c.d%6?c.sign:0),fGlobal=[0,0,0],slipGlobal=[0,0,0];c.t.forEach((d,j)=>{fGlobal[d%6]=friction[j];slipGlobal[d%6]=fixed.has(d)?0:u[d]-c.ref[j];});
    const referenceDisplacementMm=[0,0,0];c.t.forEach((d,j)=>{referenceDisplacementMm[d%6]=c.ref[j];});
    return {id:c.id,nodeId:c.nodeId,normal:n,referenceDisplacementMm,frictionGlobalN:fGlobal,slipGlobalMm:slipGlobal,axis:axes[c.d%6],sign:c.sign,active:c.active,mode:c.active?c.mode:'OPEN',normalReactionN:normal,clearanceMm:c.sign*u[c.d]+c.gap,frictionN:friction,frictionLimitN:c.mu*Math.max(0,normal),slipMm:c.t.map((d,j)=>fixed.has(d)?0:u[d]-c.ref[j])};
  });
  last={...solution,fixed:fx,free,reactions,residual,records};
  activity?.observe(records);
  let changed=false;
  for(let i=0;i<contacts.length;i++){
    const c=contacts[i],q=records[i];
    if(c.active&&q.normalReactionN < -tolN){c.active=false;c.slip=[0,0];changed=true;continue;}
    if(!c.active&&q.clearanceMm < -tolU){c.active=true;c.mode=c.mu?'STICK':'NORMAL';c.slip=[0,0];changed=true;continue;}
    if(!c.active||!c.mu)continue;
    if(c.mode==='STICK'&&norm(q.frictionN)>q.frictionLimitN+tolN){
      c.mode='SLIP';const mag=norm(q.frictionN);c.slip=q.frictionN.map(v=>v*q.frictionLimitN/mag);changed=true;
    }else if(c.mode==='SLIP'){
      const mag=norm(q.slipMm);
      if(mag<=tolU){c.mode='STICK';changed=true;continue;}
      const target=q.slipMm.map(v=>-q.frictionLimitN*v/mag);
      if(norm(target.map((v,j)=>v-c.slip[j]))<=tolN)continue;
      const scale=Math.max(1,q.frictionLimitN),columns=c.t.map(d=>{if(fixed.has(d))return [0,0];const perturb=[...load];perturb[d]+=scale;const trial=engine.solve(perturb,fx,spring);return c.t.map(j=>fixed.has(j)?0:(trial.u[j]-u[j])/scale);});
      const next=solveCoulombDisk(q.slipMm,c.slip,columns,q.frictionLimitN,tolN);
      if(next.stick)c.mode='STICK';else c.slip=next.force;changed=true;break;
    }
  }
  if(!changed){converged=records.every(r=>!contactResiduals(r,tolN,tolU).length);break;}
 }
 if(!last||error)throw Error('No stable spatial contact equilibrium: '+(error??'no solution'));
 const stepCounts=Object.fromEntries(Object.entries(engine.metrics).map(([k,v])=>[k,v-before[k]]));
 return {...last,statistics:{...last.statistics,...stepCounts,caseFactorReuse:acquired?{matrixReused:acquired.matrixReused,factorReuses:stepCounts.reusedFactorizations}:null},contact:{converged,iterations,records:last.records,model:'AXIS_ALIGNED_SINGLE_INCREMENT_COULOMB',warnings:converged?[]:['Contact iteration did not converge; last equilibrium iterate retained, not a converged contact result.'],...(!converged&&activity?{trialActivity:activity.snapshot()}:{})}};
}
