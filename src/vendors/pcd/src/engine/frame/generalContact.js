import {createReusableFrameSolver} from './reusableFactor.js';
import {refineElasticEquilibrium} from './elasticResidual.js';
import {solveCoupledBilateral} from './coupledBilateralFriction.js';
import {solveCoulombDisk} from './coulombDisk.js';
import {solveLinearConstraints} from './constraintElimination.js';
import {cross,dot} from './stiffness3d.js';
import {resolveContactSpecs,requiresGeneralSpecs} from './contactSpecs.js';
import {solveGeneralContactPath} from './contactLoadPath.js';
const finite=Number.isFinite,keys=['x','y','z','rx','ry','rz'],norm=a=>Math.hypot(...a),mul=(a,s)=>a.map(v=>v*s),unit=a=>mul(a,1/norm(a)),vec=a=>Array.isArray(a)&&a.length===3&&a.every(finite),sub=(a,b)=>a.map((v,i)=>v-b[i]);
export function requiresGeneralContact(nodes,settings){return requiresGeneralSpecs(resolveContactSpecs(nodes,settings),settings);}
function contactBasis(n){
 const axis=n.findIndex(v=>Math.abs(v)===1);
 if(axis>=0)return [0,1,2].filter(i=>i!==axis).map(i=>[0,1,2].map(j=>Number(j===i)));
 const refAxis=Math.abs(n[2])<.9?[0,0,1]:[0,1,0],t1=unit(cross(refAxis,n));return [t1,cross(n,t1)];
}
export function solveGeneralContactStep({K,rhs,fixed,spring,nodes,settings,useSparse,transform,dimension,refine},factorCache=new Map()){
 const nd=rhs.length,T=transform??Array.from({length:nd},(_,i)=>[[i,1]]),dim=dimension??nd,idx=new Map(nodes.map((n,i)=>[n.id,i]));
 const base=[...fixed].map(([i,value])=>({id:'fixed:'+i,row:[[i,1]],value}));
 for(const c of settings.constraints??[]){const row=(c.terms??[]).map(t=>{const i=idx.get(t.nodeId),j=keys.indexOf(t.dof);if(i==null||j<0||!finite(t.coefficient))throw Error('Invalid constraint term '+c.id);return [6*i+j,t.coefficient];});base.push({id:'user:'+c.id,row,value:c.value??0});}
 const frozen=settings.frozenContactStates??null,specs=resolveContactSpecs(nodes,settings),counts=new Map();specs.forEach(c=>counts.set(c.nodeId,(counts.get(c.nodeId)??0)+1));
 const contacts=specs.map((c,i)=>{
  const j=idx.get(c.nodeId),n=c.normal,t=contactBasis(n),ref=c.referenceDisplacementMm;
  if(j==null||!vec(ref))throw Error('Invalid contact node or reference '+c.id);
  const bilateral=c.bilateral===true;
  const row=v=>v.map((a,k)=>[6*j+k,a]).filter(([,a])=>a!==0);
  return {id:'contact:'+i,sourceId:c.id,nodeId:c.nodeId,j,n,t,normalRow:row(n),tangentRows:t.map(row),ref:frozen?[0,0]:t.map(v=>dot(ref,v)),plane:frozen?0:c.settlementMm-c.gapMm,mu:c.frictionCoefficient,bilateral,stiffness:c.normalStiffnessNPerMm,kt:c.frictionCoefficient>0?c.tangentialStiffnessNPerMm:null,active:bilateral||(frozen?frozen[c.id]!=='OPEN':counts.get(c.nodeId)===1),mode:frozen?(frozen[c.id]==='STICK'?'STICK':'NORMAL'):c.frictionCoefficient>0?'STICK':'NORMAL',slip:[0,0]};
 });
 const tolN=settings.contactToleranceN??1e-6,tolU=settings.contactToleranceMm??1e-7,max=settings.contactMaxIterations??80,cacheSize=settings.factorCacheSize??16;
 if(!(tolN>0&&tolU>0&&Number.isInteger(max)&&max>0)||!Number.isInteger(cacheSize)||cacheSize<0||cacheSize>256)throw Error('Invalid contact or factor-cache controls.');
 let last=null,converged=false,iterations=0,warnings=[],failure=null;
 const stats={factorizations:0,reusedFactorizations:0,linearSolves:0};
 const seeds=[...contacts].sort((a,b)=>dot(rhs.slice(6*a.j,6*a.j+3),a.n)-dot(rhs.slice(6*b.j,6*b.j+3),b.n)||a.sourceId.localeCompare(b.sourceId));
 const attempted=new Set();
 let coupled=null,normalOnly=null;
 const linearWith=(rhs,constraints,elasticRows,returnBasis=false)=>{const result=solveLinearConstraints({K,rhs,spring,useSparse,transform:T,dimension:dim,constraints,elasticRows,pivotTolerance:settings.pivotTolerance??1e-13,returnBasis,factorCache,factorCacheSize:cacheSize});for(const key of Object.keys(stats))stats[key]+=result.statistics?.stepCounts?.[key]??0;return result;};
 if(!frozen&&!settings.modalAnalysis&&contacts.length&&contacts.every(c=>c.bilateral&&c.stiffness==null&&(!c.mu||c.kt!=null))){
   const normalConstraints=[...base,...contacts.map(c=>({id:c.id+':n',row:c.normalRow,value:c.plane}))];
   let refinedCardinal=false;
   let constrainedSolve=l=>linearWith(l,normalConstraints,[]);
   // Cardinal, independent normal holds are ordinary prescribed DOFs.
   // Use the same physical-member residual refinement as the linear frame
   // when that operator is valid. Do not relax equilibrium or apply the
   // refinement to a model with an unsupported transform or junction.
   if(refine&&!transform&&!settings.constraints?.length&&contacts.every(c=>c.normalRow.length===1)){
     const normalFixed=new Map(fixed);
     for(const c of contacts){const [d,sign]=c.normalRow[0];normalFixed.set(d,c.plane/sign);}
     if(normalFixed.size===fixed.size+contacts.length){
       refinedCardinal=true;
       const engine=createReusableFrameSolver(K,{sparse:useSparse,pivotTolerance:settings.pivotTolerance??1e-13,cacheSize});
       const free=rhs.map((_,i)=>i).filter(i=>!normalFixed.has(i));
       constrainedSolve=l=>{
         const before={...engine.metrics},raw=engine.solve(l,normalFixed,spring);
         const corrected=refineElasticEquilibrium(refine,engine.solve,{u:raw.u,fixed:normalFixed,free,rhs:l,spring,tolerance:settings.elasticResidualTolerance});
         if(!corrected)throw Error('Could not evaluate bilateral frame equilibrium.');
         for(const key of Object.keys(stats))stats[key]+=engine.metrics[key]-before[key];
         const multipliers=new Map([...normalFixed].map(([d])=>['fixed:'+d,corrected.reactions[d]+spring[d]*corrected.u[d]]));
         for(const c of contacts){const [d,sign]=c.normalRow[0];multipliers.set(c.id+':n',multipliers.get('fixed:'+d)*sign);multipliers.delete('fixed:'+d);}
         return {...raw,...corrected,free,multipliers,redundant:[]};
       };
     }
   }
   // Without tangent forces there is no nonlinear problem, but the same
   // prescribed normal frame still needs its physical residual refinement.
   if(refinedCardinal&&contacts.every(c=>c.mu===0))normalOnly=constrainedSolve(rhs);
   else coupled=solveCoupledBilateral({contacts,load:rhs,linear:constrainedSolve,fixed,tolerance:tolN,maxIterations:max});
   if(coupled?.witness&&!coupled.witness.accepted)warnings.push('Coupled friction update did not meet the constitutive tolerance; checking the standard active set.');
 }
 for(let iter=0;iter<(contacts.length?max:1);iter++){
  const coupledAccepted=Boolean(coupled?.s);
  iterations=coupledAccepted?coupled.witness.iterations:iter+1;
  const load=coupledAccepted?coupled.applied:[...rhs],constraints=[...base],elasticRows=[];
  for(const c of contacts)if(c.active&&!coupledAccepted&&!normalOnly){
   const normal={id:c.id+':n',row:c.normalRow,value:c.plane};
   if(c.stiffness==null)constraints.push(normal);else elasticRows.push({...normal,stiffness:c.stiffness});
   if(c.mode==='STICK')for(let k=0;k<2;k++){
    if(c.bilateral&&c.tangentRows[k].length===1&&fixed.has(c.tangentRows[k][0][0]))continue;
    const row={id:c.id+':t'+k,row:c.tangentRows[k],value:c.ref[k]};
    if(c.kt==null)constraints.push(row);else elasticRows.push({...row,stiffness:c.kt});
   }
   if(c.mode==='SLIP')for(let k=0;k<2;k++)for(const [d,v] of c.tangentRows[k])load[d]+=v*c.slip[k];
  }
  const linear=(rhs,returnBasis=false)=>linearWith(rhs,constraints,elasticRows,returnBasis);
  let s;
  try{s=normalOnly??(coupledAccepted?coupled.s:linear(load,Boolean(settings.modalAnalysis)));}
  catch(e){
   failure=e.message;
   if(!frozen&&!last&&/singular|unrestrained|zero-stiffness|ill-conditioned/i.test(failure)){
    const next=seeds.find(c=>!c.active&&!attempted.has(c.id)&&!contacts.some(a=>a.active&&a.j===c.j&&dot(a.n,c.n)<-1+1e-10&&a.stiffness==null&&c.stiffness==null));
    if(next){next.active=true;attempted.add(next.id);continue;}
   }
   if(last){warnings.push('Contact active set incompatible: '+failure+'; last equilibrium retained.');break;}
   throw e;
  }
  const reactions=s.reactions.map((v,i)=>v+load[i]-rhs[i]),records=contacts.map(c=>{
   const u=s.u.slice(6*c.j,6*c.j+3),normal=c.active?(c.stiffness==null?s.multipliers.get(c.id+':n'):s.elasticReactions.get(c.id+':n'))??0:0;
   const selected=coupledAccepted?coupled.forceById.get(c.id):null;
   const friction=selected?.force??(c.active?(c.mode==='STICK'?[0,1].map(k=>(c.kt==null?s.multipliers:s.elasticReactions).get(c.id+':t'+k)??0):c.mode==='SLIP'?c.slip:[0,0]):[0,0]);
   const tangentDisplacement=c.t.map((t,k)=>c.bilateral&&c.tangentRows[k].length===1&&fixed.has(c.tangentRows[k][0][0])?0:dot(u,t)-c.ref[k]);
   return {id:c.sourceId,nodeId:c.nodeId,normal:c.n,referenceDisplacementMm:c.t[0].map((v,i)=>v*c.ref[0]+c.t[1][i]*c.ref[1]),mode:selected?.mode??(c.active?c.mode:'OPEN'),active:c.active,normalReactionN:normal,...(c.bilateral?{bilateral:true}:{}),clearanceMm:dot(u,c.n)-c.plane,frictionN:friction,slipGlobalMm:c.t[0].map((x,i)=>x*tangentDisplacement[0]+c.t[1][i]*tangentDisplacement[1]),frictionGlobalN:c.t[0].map((x,i)=>x*friction[0]+c.t[1][i]*friction[1]),frictionLimitN:c.mu*(c.bilateral?Math.abs(normal):Math.max(0,normal)),slipMm:tangentDisplacement,normalStiffnessNPerMm:c.stiffness,...(c.kt==null?{}:{tangentialStiffnessNPerMm:c.kt}),normalSpringEnergyNmm:c.active&&c.stiffness!=null?.5*normal*normal/c.stiffness:0};
  });
  last={...s,reactions,fixed:new Map(fixed),records,elasticRows};
  if(frozen||coupledAccepted||normalOnly){converged=true;break;}
  const tensile=contacts.map((c,i)=>({c,q:records[i]})).filter(x=>x.c.active&&!x.c.bilateral&&x.q.normalReactionN< -tolN).sort((a,b)=>a.q.normalReactionN-b.q.normalReactionN);
  if(tensile.length){const c=tensile[0].c;c.active=false;c.slip=[0,0];continue;}
  const violated=contacts.map((c,i)=>({c,q:records[i]})).filter(x=>!x.c.active&&x.q.clearanceMm< -tolU).sort((a,b)=>a.q.clearanceMm-b.q.clearanceMm||a.c.sourceId.localeCompare(b.c.sourceId));
  if(violated.length){const c=violated[0].c;c.active=true;c.mode=c.mu?'STICK':'NORMAL';c.slip=[0,0];continue;}
  let changed=false;
  for(let i=0;i<contacts.length;i++){
   const c=contacts[i],q=records[i];if(!c.active||!c.mu)continue;
   if(c.mode==='STICK'&&norm(q.frictionN)>q.frictionLimitN+tolN){c.mode='SLIP';c.slip=mul(q.frictionN,q.frictionLimitN/norm(q.frictionN));changed=true;}
   else if(c.mode==='SLIP'){
    const mag=norm(q.slipMm);
    if(c.kt==null&&mag<=tolU){c.mode='STICK';changed=true;continue;}
    const cap=c.kt==null?q.frictionLimitN:Math.min(q.frictionLimitN,c.kt*mag);
    const target=mag===0?[0,0]:mul(q.slipMm,-cap/mag);
    if(c.kt!=null&&c.kt*mag<q.frictionLimitN-tolN){c.mode='STICK';changed=true;continue;}
    if(norm(sub(target,c.slip))<=tolN)continue;
    // Measure local 2x2 tangent compliance by two solves on the unchanged active set.
    // This avoids oscillation of the old friction direction iteration on anisotropic pipes.
    const scale=Math.max(1,q.frictionLimitN),columns=c.tangentRows.map(row=>{
      if(c.bilateral&&row.length===1&&fixed.has(row[0][0]))return [0,0];
      const perturb=[...load];for(const [d,v] of row)perturb[d]+=scale*v;
      const trial=linear(perturb);
      return c.tangentRows.map(t=>t.reduce((a,[d,v])=>a+v*(trial.u[d]-s.u[d]),0)/scale);
    });
    // Add the contact spring compliance without changing the measured frame compliance.
    // The residual slip is u - ref + force / kt; only this part drives plastic flow.
    const compliance=c.kt==null?columns:columns.map((col,i)=>col.map((v,j)=>v+(i===j?1/c.kt:0)));
    const slip=c.kt==null?q.slipMm:q.slipMm.map((v,i)=>v+c.slip[i]/c.kt);
    const next=solveCoulombDisk(slip,c.slip,compliance,q.frictionLimitN,tolN);
    if(next.stick)c.mode='STICK';else c.slip=next.force;
    changed=true;break;
   }
  }
  if(!changed){converged=true;break;}
 }
 if(!last)throw Error('No general constraint solution.');
 const ambiguous=new Set(last.redundant.filter(id=>id.startsWith('contact:')&&id.endsWith(':n')).map(id=>id.split(':').slice(0,2).join(':')));
 for(let i=0;i<contacts.length;i++)for(let j=i+1;j<contacts.length;j++){
  const a=contacts[i],b=contacts[j],p=last.records[i],q=last.records[j];
  if(a.j===b.j&&a.stiffness==null&&b.stiffness==null&&Math.abs(dot(a.n,b.n))>1-1e-10&&Math.abs(p.clearanceMm)<=tolU&&Math.abs(q.clearanceMm)<=tolU){ambiguous.add(a.id);ambiguous.add(b.id);}
 }
 if(last.redundant.length)warnings.push('Redundant equality rows have indeterminate individual reaction sharing: '+last.redundant.join(', '));
 if(ambiguous.size){warnings.push('Coincident ideal contact reactions cannot be uniquely assigned; total node reactions retained.');last.records.forEach((q,i)=>{if(ambiguous.has(contacts[i].id))q.reactionSharing='INDETERMINATE';});}
 if(frozen){warnings.push('Frozen operating support tangent: zero incremental offsets, bilateral active normal/stick restraints; signed incremental reactions are not a new unilateral equilibrium.');for(const q of last.records){q.operatingMode=frozen[q.id];q.resultBasis='FROZEN_OPERATING_TANGENT';}if(Object.values(frozen).includes('SLIP'))warnings.push('Sliding operating contact: normal tangent retained; coupled friction tangent unavailable.');}
 if(!converged)warnings.push('General contact iteration did not converge; retained last equilibrium iterate.');
 return {...last,statistics:{...last.statistics,...stats},contact:{converged:converged&&!ambiguous.size,iterations,records:last.records,...(coupled?.witness?{coupledFriction:{...coupled.witness,...(settings.traceCoupledFriction?{initialNormalN:coupled.initialNormalN,normalInfluence:coupled.normalInfluence,tangentDofs:coupled.tangentDofs,contactIds:coupled.contactIds}: {})}}:{}),model:frozen?'FROZEN_OPERATING_TANGENT':contacts.some(c=>c.kt!=null)?'GENERAL_CONSTRAINT_FINITE_TANGENTIAL_STIFFNESS':'GENERAL_CONSTRAINT_SINGLE_INCREMENT_COULOMB',warnings},constraintReactions:Object.fromEntries(last.multipliers),contactTangentRows:last.elasticRows};
}
export function solveGeneralContact(problem){
 const {nodes,settings}=problem,specs=resolveContactSpecs(nodes,settings);
 if(specs.length&&!settings.frozenContactStates&&!settings.incrementalContact&&(settings.contactLoadStages||settings.contactLoadPath&&settings.contactLoadPath!=='SINGLE_INCREMENT'))return solveGeneralContactPath(problem,settings,specs,solveGeneralContactStep);
 return solveGeneralContactStep({...problem,settings:{...settings,contacts:specs}});
}
