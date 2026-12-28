import {adjustNormals} from './contactNormals.js';
import {tangentialRecord,regularizedCompliance} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/finiteFriction.js';
import {solveCoulombDisk} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/coulombDisk.js';
import {solveCoupledFriction} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/coupledFriction.js';
import {recoverCoupledContactBranch} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/coupledContactBranches.js';
import {solveLinearConstraints} from './constraintElimination.js';
import {cross,dot} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/stiffness3d.js';
import {withFrictionRecovery} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/hybridFriction.js';
import {resolveContactSpecs,requiresGeneralSpecs} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/contactSpecs.js';
import {contactResiduals} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/contactFailure.js';
import {solveGeneralContactPath} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/contactLoadPath.js';
import {applyFrictionIncrement,measureFrictionResponse,solveFrictionProjection} from './multiContactFriction.js';
import {initializeContacts} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/contactWarmStart.js';
const finite=Number.isFinite,keys=['x','y','z','rx','ry','rz'],norm=a=>Math.hypot(...a),mul=(a,s)=>a.map(v=>v*s),unit=a=>mul(a,1/norm(a)),vec=a=>Array.isArray(a)&&a.length===3&&a.every(finite),sub=(a,b)=>a.map((v,i)=>v-b[i]);
export function requiresGeneralContact(nodes,settings){return requiresGeneralSpecs(resolveContactSpecs(nodes,settings),settings);}
function contactBasis(n){
 const axis=n.findIndex(v=>Math.abs(v)===1);
 if(axis>=0)return [0,1,2].filter(i=>i!==axis).map(i=>[0,1,2].map(j=>Number(j===i)));
 const refAxis=Math.abs(n[2])<.9?[0,0,1]:[0,1,0],t1=unit(cross(refAxis,n));return [t1,cross(n,t1)];
}
export const solveGeneralContactStep=withFrictionRecovery(solveTrial);
function solveTrial({K,rhs,fixed,spring,nodes,settings,useSparse,transform,dimension},{factorCache,specs,coupled,max,stats,probe,activity,seed,compliance}){
 const nd=rhs.length,T=transform??Array.from({length:nd},(_,i)=>[[i,1]]),dim=dimension??nd,idx=new Map(nodes.map((n,i)=>[n.id,i]));
 const base=[...fixed].map(([i,value])=>({id:'fixed:'+i,row:[[i,1]],value}));
 for(const c of settings.constraints??[]){const row=(c.terms??[]).map(t=>{const i=idx.get(t.nodeId),j=keys.indexOf(t.dof);if(i==null||j<0||!finite(t.coefficient))throw Error('Invalid constraint term '+c.id);return [6*i+j,t.coefficient];});base.push({id:'user:'+c.id,row,value:c.value??0});}
 const frozen=settings.frozenContactStates??null,counts=new Map();specs.forEach(c=>counts.set(c.nodeId,(counts.get(c.nodeId)??0)+1));
 if(coupled)specs.sort((a,b)=>a.id.localeCompare(b.id));
 const modeFor=mu=>mu>0?(coupled?'SLIP':'STICK'):'NORMAL';
 const contacts=specs.map((c,i)=>{
  const j=idx.get(c.nodeId),n=c.normal,t=contactBasis(n),ref=c.referenceDisplacementMm;
  if(j==null||!vec(ref))throw Error('Invalid contact node or reference '+c.id);
  const row=v=>v.map((a,k)=>[6*j+k,a]).filter(([,a])=>a!==0);
  const bilateral=c.bilateral===true;
  const active=bilateral||(frozen?frozen[c.id]!=='OPEN':counts.get(c.nodeId)===1||settings.contactRecovery&&c.gapMm===0&&c.frictionCoefficient>0&&!specs.some(o=>o!==c&&o.nodeId===c.nodeId&&o.gapMm===0&&dot(o.normal,c.normal)<-1+1e-10));
  return {id:'contact:'+i,sourceId:c.id,nodeId:c.nodeId,j,n,t,bilateral,normalRow:row(n),tangentRows:t.map(row),ref:frozen?[0,0]:t.map(v=>dot(ref,v)),plane:frozen?0:c.settlementMm-c.gapMm,mu:c.frictionCoefficient,stiffness:c.normalStiffnessNPerMm,kt:c.tangentialStiffnessNPerMm,active,mode:frozen?(frozen[c.id]==='STICK'?'STICK':'NORMAL'):modeFor(c.frictionCoefficient),slip:[0,0]};
 });
 const tolN=settings.contactToleranceN??1e-6,tolU=settings.contactToleranceMm??1e-7,cacheSize=settings.factorCacheSize??16;
 initializeContacts(contacts,seed,coupled);
 if(!(tolN>0&&tolU>0&&Number.isInteger(max)&&max>0)||!Number.isInteger(cacheSize)||cacheSize<0||cacheSize>256)throw Error('Invalid contact or factor-cache controls.');
 const admissible=records=>records.every(q=>contactResiduals(q,tolN,tolU).length===0);
 // On reversal, the previous friction vector is only a predictor. Re-equilibrate
 // the coupled forces before deciding to open any of the previously seated faces.
 const predictCoupled=Boolean(coupled&&seed&&contacts.length>=10);
 const normalVisited=new Set();let normalSeeded=predictCoupled,last=null,converged=false,iterations=0,warnings=[],failure=null;
 const seeds=[...contacts].sort((a,b)=>dot(rhs.slice(6*a.j,6*a.j+3),a.n)-dot(rhs.slice(6*b.j,6*b.j+3),b.n)||a.sourceId.localeCompare(b.sourceId));
 const attempted=new Set();
 const buildTrial=()=>{
  const load=[...rhs],constraints=[...base],elasticRows=[];
  for(const c of contacts)if(c.active){
   const normal={id:c.id+':n',row:c.normalRow,value:c.plane};
   if(c.stiffness==null)constraints.push(normal);else elasticRows.push({...normal,stiffness:c.stiffness});
   if(c.mode==='STICK')for(let k=0;k<2;k++){const row={id:c.id+':t'+k,row:c.tangentRows[k],value:c.ref[k]};if(c.kt==null)constraints.push(row);else elasticRows.push({...row,stiffness:c.kt});}
   if(c.mode==='SLIP')for(let k=0;k<2;k++)for(const [d,v] of c.tangentRows[k])load[d]+=v*c.slip[k];
  }
  const homogeneous=rows=>rows.map(row=>({...row,value:0}));
  let incremental;
  const linear=(rhs,returnBasis=false,increment=false)=>{const result=increment&&incremental?incremental(rhs):solveLinearConstraints({K,rhs,spring,useSparse,transform:T,dimension:dim,
   registerIncrement:fn=>{incremental=fn;},
   constraints:increment?homogeneous(constraints):constraints,elasticRows:increment?homogeneous(elasticRows):elasticRows,
   pivotTolerance:settings.pivotTolerance??1e-13,returnBasis,factorCache,factorCacheSize:cacheSize});for(const key of Object.keys(stats))stats[key]+=result.statistics?.stepCounts?.[key]??0;return result;};
  return {load,elasticRows,linear};
 };
 const recordTrial=(s,load,elasticRows)=>{
  const reactions=s.reactions.map((v,i)=>v+load[i]-rhs[i]),records=contacts.map(c=>{
   const u=s.u.slice(6*c.j,6*c.j+3),normal=c.active?(c.stiffness==null?s.multipliers.get(c.id+':n'):s.elasticReactions.get(c.id+':n'))??0:0;
   const friction=c.active?(c.mode==='STICK'?[0,1].map(k=>(c.kt==null?s.multipliers:s.elasticReactions).get(c.id+':t'+k)??0):c.mode==='SLIP'?c.slip:[0,0]):[0,0];
   const frictionLimitN=c.mu*(c.bilateral?Math.abs(normal):Math.max(0,normal));
   return {id:c.sourceId,nodeId:c.nodeId,normal:c.n,...(c.bilateral?{bilateral:true}:{}),referenceDisplacementMm:c.t[0].map((v,i)=>v*c.ref[0]+c.t[1][i]*c.ref[1]),mode:c.active?c.mode:'OPEN',active:c.active,normalReactionN:normal,clearanceMm:dot(u,c.n)-c.plane,frictionN:friction,slipGlobalMm:c.t[0].map((x,i)=>x*(dot(u,c.t[0])-c.ref[0])+c.t[1][i]*(dot(u,c.t[1])-c.ref[1])),frictionGlobalN:c.t[0].map((x,i)=>x*friction[0]+c.t[1][i]*friction[1]),frictionLimitN,slipMm:c.t.map((t,k)=>dot(u,t)-c.ref[k]),normalStiffnessNPerMm:c.stiffness,normalSpringEnergyNmm:c.active&&c.stiffness!=null?.5*normal*normal/c.stiffness:0,...(c.kt!=null?tangentialRecord({t:c.t,ref:c.ref,relative:c.t.map((t,k)=>dot(u,t)-c.ref[k]),friction,kt:c.kt,active:c.active,mode:c.mode}):{})};
  });
  return {...s,reactions,fixed:new Map(fixed),records,elasticRows};
 };
 const evaluate=()=>{const {load,elasticRows,linear}=buildTrial();return recordTrial(linear(load,Boolean(settings.modalAnalysis)),load,elasticRows);};
 const seenTrials=new Set(),visited=predictCoupled?new Set():null;let recoveryAttempted=false,polish=null;
 for(let iter=0;iter<(contacts.length?max:1);iter++){
  iterations=iter+1;
  const signature=JSON.stringify(contacts.map(c=>[c.active,c.mode,...c.slip.map(v=>Math.round(v/tolN))]));
  if(!probe&&!frozen&&!recoveryAttempted&&last&&seenTrials.has(signature)&&contacts.length===2&&contacts.every(c=>c.kt!=null&&c.mu&&c.stiffness==null)){
   recoveryAttempted=true;const recovery=recoverCoupledContactBranch({contacts,records:last.records,evaluate,tolN,tolU,budget:max-iter});
   if(recovery.result&&admissible(recovery.result.records)){last=recovery.result;iterations=iter+recovery.attempts;converged=true;warnings.push('Repeated contact active set recovered by coupled two-contact branch equilibrium.');break;}
   iter+=recovery.attempts;iterations=Math.min(max,iter+1);if(iter>=max)break;
  }
  seenTrials.add(signature);const {load,elasticRows,linear}=buildTrial();
  let s;
  try{s=polish??linear(load,Boolean(settings.modalAnalysis));polish=null;}
  catch(e){
   failure=e.message;
   if(!frozen&&!last&&(/singular|unrestrained|zero-stiffness|ill-conditioned/i.test(failure)||seed&&/Incompatible constraint/.test(failure))){
    if(probe)return {contact:{iterations,converged:false}};
    if(coupled){coupled=false;for(const c of contacts)c.mode=modeFor(c.mu);continue;}
    const next=seeds.find(c=>!c.active&&!attempted.has(c.id)&&!contacts.some(a=>a.active&&a.j===c.j&&dot(a.n,c.n)<-1+1e-10&&a.stiffness==null&&c.stiffness==null));
    if(next){next.active=true;attempted.add(next.id);continue;}
   }
   if(last){warnings.push('Contact active set incompatible: '+failure+'; last equilibrium retained.');break;}
   throw e;
  }
  let coupledMove=false;
  if(coupled){
   if(!normalSeeded){
    last=recordTrial(s,load,elasticRows);
    if(adjustNormals(contacts,last.records,tolN,tolU,modeFor,settings.contactRecovery?normalVisited:undefined)){activity?.observe(last.records);continue;}
    normalSeeded=true;
   }
   const bearing=contacts.filter(c=>c.active&&c.mu>0);
   if(bearing.length){
    const solveIncrement=delta=>linear(delta,false,true);
    const active=contacts.map(c=>Number(c.active)).join('');
    const response=measureFrictionResponse(bearing,load.length,s,solveIncrement,compliance,active);
    const initial=bearing.flatMap(c=>c.slip);
    // Near stick, normalizing tiny slip amplifies projection error. Keep the physical checks unchanged.
    const projected=solveFrictionProjection(response,initial,bearing.length>2?tolN*1e-5:tolN*0.05,settings.contactRecovery?Math.min(16,max-iterations):max-iterations,settings.contactRecovery,predictCoupled);
    iter+=projected.iterations;
    iterations=Math.min(max,iter+1);
    const delta=Array(load.length).fill(0);
    coupledMove=projected.force.some((value,i)=>value!==initial[i]);
    for(const [i,c] of bearing.entries()){
     const next=projected.force.slice(2*i,2*i+2);
     for(const [k,row] of c.tangentRows.entries())for(const [dof,value] of row)delta[dof]+=value*(next[k]-c.slip[k]);
     c.slip=next;
    }
    if(coupledMove){
     s=applyFrictionIncrement(s,solveIncrement(delta));
     for(let i=0;i<load.length;i++)load[i]+=delta[i];
    }
   }
  }
  last=recordTrial(s,load,elasticRows);const records=last.records;
  activity?.observe(records);
  if(frozen){converged=true;break;}
  if(adjustNormals(contacts,records,tolN,tolU,modeFor,visited))continue;
  if(coupled){
   for(const q of records)if(q.mode==='SLIP'&&norm(q.slipMm)<=tolU){
    q.mode='STICK';
    if(q.tangentialStiffnessNPerMm!=null)q.plasticReferenceMm=q.referenceDisplacementMm;
   }
   if(admissible(records)){converged=true;break;}
   // Keep the corrected equilibrium for iterative refinement. Resolving the
   // entire RHS here loses small sliding corrections on stiff frames.
   if(coupledMove&&contacts.length>=10)polish=s;
   if(!coupledMove || (seed && contacts.length>2 && !predictCoupled))break;
   continue;
  }
  let changed=false;
  // Every over-limit sticking contact must be released before a sliding update.
  for(const [i,c] of contacts.entries()){
   const q=records[i];
   const force=norm(q.frictionN);
   if(c.active&&c.mu&&c.mode==='STICK'&&force>q.frictionLimitN+tolN){
    c.mode='SLIP';c.slip=mul(q.frictionN,q.frictionLimitN/force);changed=true;
   }
  }
  if(changed)continue;
  for(let i=0;i<contacts.length;i++){
   const c=contacts[i],q=records[i];if(!c.active||!c.mu)continue;
   if(c.mode==='SLIP'){
    const mag=norm(q.slipMm);if(c.kt==null&&mag<=tolU){c.mode='STICK';changed=true;continue;}
    if(mag>tolU){const target=mul(q.slipMm,-q.frictionLimitN/mag);if(norm(sub(target,c.slip))<=tolN)continue;}
    // Measure local 2x2 tangent compliance by two solves on the unchanged active set.
    // This avoids oscillation of the old friction direction iteration on anisotropic pipes.
    const scale=Math.max(1,q.frictionLimitN),beta=[],columns=c.tangentRows.map(row=>{
      const perturb=[...load];for(const [d,v] of row)perturb[d]+=scale*v;
      const trial=linear(perturb);
      const normal=(c.stiffness==null?trial.multipliers:trial.elasticReactions).get(c.id+':n')??0;
      beta.push((normal-q.normalReactionN)/scale);
      return c.tangentRows.map(t=>t.reduce((a,[d,v])=>a+v*(trial.u[d]-s.u[d]),0)/scale);
    });
    const compliance=regularizedCompliance(columns,c.kt);
    const next=(c.kt!=null?solveCoupledFriction({slip:q.slipMm,current:c.slip,columns:compliance,normal:q.normalReactionN,beta,mu:c.mu,toleranceN:tolN}):null)??solveCoulombDisk(q.slipMm,c.slip,compliance,q.frictionLimitN,tolN,c.kt!=null);
    if(c.kt==null){if(next.stick)c.mode='STICK';else c.slip=next.force;changed=true;break;}
    if(next.stick){c.mode='STICK';changed=true;break;}if(norm(sub(next.force,c.slip))>tolN*0.1){c.slip=next.force;changed=true;break;}
   }
  }
  if(!changed){converged=admissible(records);break;}
 }
 if(!last)throw Error('No general constraint solution.');
 const ambiguous=new Set(last.redundant.filter(id=>id.startsWith('contact:')&&id.endsWith(':n')).map(id=>id.split(':').slice(0,2).join(':')));
 const shared=new Set();
 for(let i=0;i<contacts.length;i++)for(let j=i+1;j<contacts.length;j++){
  const a=contacts[i],b=contacts[j],p=last.records[i],q=last.records[j];
  if(a.j===b.j&&a.active&&b.active&&a.stiffness==null&&b.stiffness==null&&Math.abs(dot(a.n,b.n))<1e-10&&
    (a.bilateral&&a.kt==null&&a.mu>0&&p.mode==='STICK'||b.bilateral&&b.kt==null&&b.mu>0&&q.mode==='STICK'))shared.add(a.nodeId);
  if(a.j===b.j&&a.stiffness==null&&b.stiffness==null&&Math.abs(dot(a.n,b.n))>1-1e-10&&Math.abs(p.clearanceMm)<=tolU&&Math.abs(q.clearanceMm)<=tolU){ambiguous.add(a.id);ambiguous.add(b.id);}
 }
 if(last.redundant.length)warnings.push('Redundant equality rows have indeterminate individual reaction sharing: '+last.redundant.join(', '));
 if(shared.size)warnings.push('At '+[...shared].join(', ')+', ideal stick and a second normal constraint overlap. Review the total nodal reaction. Individual face forces may be nonunique.');
 if(ambiguous.size){warnings.push('Coincident ideal contact reactions cannot be uniquely assigned; total node reactions retained.');last.records.forEach((q,i)=>{if(ambiguous.has(contacts[i].id))q.reactionSharing='INDETERMINATE';});}
 if(frozen){warnings.push('Frozen operating support tangent: zero incremental offsets, bilateral active normal/stick restraints; signed incremental reactions are not a new unilateral equilibrium.');for(const q of last.records){q.operatingMode=frozen[q.id];q.resultBasis='FROZEN_OPERATING_TANGENT';}if(Object.values(frozen).includes('SLIP'))warnings.push('Sliding operating contact: normal tangent retained; coupled friction tangent unavailable.');}
 if(!converged)warnings.push('General contact iteration did not converge; retained last equilibrium iterate.');
 const settled=converged&&!ambiguous.size;
 return {...last,statistics:{...last.statistics,...stats},contact:{converged:settled,iterations,records:last.records,model:frozen?'FROZEN_OPERATING_TANGENT':coupled?'GENERAL_CONSTRAINT_COUPLED_COULOMB':'GENERAL_CONSTRAINT_SINGLE_INCREMENT_COULOMB',warnings,...(activity?{trialActivity:activity.snapshot()}:{})},constraintReactions:Object.fromEntries(last.multipliers),contactTangentRows:last.elasticRows};
}
export function solveGeneralContact(problem){
 const {nodes,settings}=problem,specs=resolveContactSpecs(nodes,settings);
 if(specs.length&&!settings.frozenContactStates&&!settings.incrementalContact&&(settings.contactLoadStages||settings.contactLoadPath&&settings.contactLoadPath!=='SINGLE_INCREMENT'))return solveGeneralContactPath(problem,settings,specs,solveGeneralContactStep);
 return solveGeneralContactStep(problem);
}
