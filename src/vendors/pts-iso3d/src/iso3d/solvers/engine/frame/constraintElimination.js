import {addSparse,sparseMatrix,sparseMultiply,solveSparseSystem,solveDenseScaled} from './sparseLdl.js';
import {matrix,mv} from './stiffness3d.js';
import {createReusableFrameSolver} from './reusableFactor.js';
const finite=Number.isFinite;
const acc=(m,k,v)=>{const x=(m.get(k)??0)+v;if(Math.abs(x)<1e-15)m.delete(k);else m.set(k,x);};
const dotRow=(row,u)=>{let v=0;for(const [i,a] of row)v+=a*u[i];return v;};
export function projectRow(row,transform){
 const r=new Map();for(const [i,v] of row)for(const [j,a] of transform[i])acc(r,j,v*a);return r;
}
// Affine elimination of independent equality rows, with exact multiplier recovery.
// The physical spring matrix is condensed together with the elastic stiffness.
export function solveLinearConstraints({K,rhs,spring,useSparse,transform,dimension,constraints,tolerance=1e-12,pivotTolerance=1e-13,returnBasis=false,elasticRows=[],factorCache=null,factorCacheSize=16,registerIncrement}){
 const nd=rhs.length;
 const red=useSparse?sparseMatrix(dimension):matrix(dimension),rload=Array(dimension).fill(0);
 const insert=(a,b,v)=>{if(useSparse)addSparse(red,a,b,v);else red[a][b]+=v;};
 for(let i=0;i<nd;i++){
  for(const [a,v] of transform[i])rload[a]+=v*rhs[i];
  for(const [j,k] of (useSparse?K[i]:K[i].entries()))if(k!==0)for(const [a,v] of transform[i])for(const [b,w] of transform[j])insert(a,b,k*v*w);
  if(spring[i])for(const [a,v] of transform[i])for(const [b,w] of transform[i])insert(a,b,spring[i]*v*w);
 }
 for(const e of elasticRows){
  if(!finite(e.stiffness)||e.stiffness<=0||!finite(e.value))throw Error('Invalid elastic constraint '+e.id);
  const row=projectRow(e.row,transform);
  for(const [a,v] of row){rload[a]+=e.stiffness*e.value*v;for(const [b,w] of row)insert(a,b,e.stiffness*v*w);}
 }
 const elimination=[],redundant=[];
 const fixed=new Set(),all=new Set();
 for(const c of constraints){
  if(!c?.id||all.has(c.id)||!finite(c.value)||!c.row?.length||!c.row.every(([i,v])=>Number.isInteger(i)&&i>=0&&i<nd&&finite(v)))throw Error('Invalid equality constraint '+c?.id);
  all.add(c.id);
  const row=projectRow(c.row,transform),combo=new Map([[c.id,1]]);let value=c.value;
  const scale=Math.max(1,...[...row.values()].map(Math.abs));
  for(const e of elimination){const factor=row.get(e.pivot)??0;if(factor===0)continue;for(const [j,v] of e.row)acc(row,j,-factor*v);for(const [key,v] of e.combo)acc(combo,key,-factor*v);value-=factor*e.value;}
  const candidates=[...row].filter(([i,v])=>!fixed.has(i)&&Math.abs(v)>tolerance*scale).sort((a,b)=>Math.abs(b[1])-Math.abs(a[1]));
  if(!candidates.length){if(Math.abs(value)>tolerance*Math.max(1,Math.abs(c.value)))throw Error('Incompatible constraint '+c.id);redundant.push(c.id);continue;}
  const [pivot,factor]=candidates[0];
  for(const [j,v] of row)row.set(j,v/factor);for(const [key,v] of combo)combo.set(key,v/factor);
  row.set(pivot,1);elimination.push({pivot,row,value:value/factor,combo});fixed.add(pivot);
 }
 const free=Array.from({length:dimension},(_,i)=>i).filter(i=>!fixed.has(i)),fidx=new Map(free.map((i,k)=>[i,k]));
 const T=Array.from({length:dimension},(_,i)=>fidx.has(i)?new Map([[fidx.get(i),1]]):new Map()),u0=Array(dimension).fill(0);
 for(let k=elimination.length-1;k>=0;k--){const e=elimination[k],i=e.pivot;u0[i]=e.value;for(const [j,v] of e.row){if(j===i)continue;u0[i]-=v*u0[j];for(const [a,w] of T[j])acc(T[i],a,-v*w);}}
 const fK=useSparse?sparseMatrix(free.length):matrix(free.length),fload=Array(free.length).fill(0),ku0=useSparse?sparseMultiply(red,u0):mv(red,u0);
 for(let i=0;i<dimension;i++){
  for(const [a,v] of T[i])fload[a]+=v*(rload[i]-ku0[i]);
  for(const [j,k] of (useSparse?red[i]:red[i].entries()))if(k!==0)for(const [a,v] of T[i])for(const [b,w] of T[j]){if(useSparse)addSparse(fK,a,b,k*v*w);else fK[a][b]+=k*v*w;}
 }
 const freeIds=free.map((_,i)=>i),zero=Array(free.length).fill(0);
 let solved,stepCounts={factorizations:0,reusedFactorizations:0,linearSolves:0};
 if(factorCache&&factorCacheSize>0&&free.length){
  // K, physical transform and springs are invariant in this contact solve.
  // Exact tangent basis and active elastic rows identify the reduced matrix.
  const key=JSON.stringify([T.map(row=>[...row]),elasticRows.map(e=>[e.row,e.stiffness])]);
  let engine=factorCache.get(key);
  if(engine){factorCache.delete(key);factorCache.set(key,engine);}
  else{engine=createReusableFrameSolver(fK,{sparse:useSparse,pivotTolerance,cacheSize:1});factorCache.set(key,engine);if(factorCache.size>factorCacheSize)factorCache.delete(factorCache.keys().next().value);}
  const before={...engine.metrics};solved=engine.solve(fload,new Map(),zero);for(const key of Object.keys(stepCounts))stepCounts[key]=engine.metrics[key]-before[key];
  // A coupled friction probe changes only the RHS. Keep this closure local to
  // the exact active set, with homogeneous offsets for all incremental solves.
  registerIncrement?.(delta=>{
   const load=Array(dimension).fill(0),projected=Array(free.length).fill(0);
   for(let i=0;i<nd;i++)if(delta[i])for(const [a,v] of transform[i])load[a]+=v*delta[i];
   for(let i=0;i<dimension;i++)for(const [a,v] of T[i])projected[a]+=v*load[i];
   const prior={...engine.metrics},solution=engine.solve(projected,new Map(),zero);
   const counts=Object.fromEntries(Object.keys(stepCounts).map(k=>[k,engine.metrics[k]-prior[k]]));
   return recover(solution,load,counts,true);
  });
 }else solved=free.length?(useSparse?solveSparseSystem(fK,fload,freeIds,new Map(),zero,{pivotTolerance}):solveDenseScaled(fK,fload,freeIds,new Map(),zero,pivotTolerance)):{u:[],statistics:{algorithm:'all-constrained'}};
 if(free.length&&!(factorCache&&factorCacheSize>0))stepCounts={factorizations:1,reusedFactorizations:0,linearSolves:1};
 return recover(solved,rload,stepCounts,false);
 function recover(solved,rload,stepCounts,increment){
 const q=T.map((row,i)=>(increment?0:u0[i])+dotRow(row,solved.u)),u=transform.map(row=>dotRow(row,q));
 const gradient=(useSparse?sparseMultiply(red,q):mv(red,q)).map((v,i)=>v-rload[i]),remaining=[...gradient],multipliers=new Map(constraints.map(c=>[c.id,0]));
 // Rows have unit pivot and zeros in previous pivots. Recover original multipliers.
 for(const e of elimination){const lambda=remaining[e.pivot];for(const [i,v] of e.row)remaining[i]-=lambda*v;for(const [id,v] of e.combo)multipliers.set(id,(multipliers.get(id)??0)+lambda*v);}
 const reactions=spring.map((k,i)=>-k*u[i]),elasticReactions=new Map();
 for(const e of elasticRows){const force=e.stiffness*((increment?0:e.value)-dotRow(e.row,u));elasticReactions.set(e.id,force);for(const [i,v] of e.row)reactions[i]+=v*force;}
 for(const c of constraints)for(const [i,v] of c.row)reactions[i]+=v*(multipliers.get(c.id)??0);
 const residual=Math.max(0,...remaining.map(Math.abs));
 const modalBasis=returnBasis?transform.map(row=>{const out=new Map();for(const [i,a] of row)for(const [j,b] of T[i])acc(out,j,a*b);return [...out];}):undefined;
 return {u,reactions,multipliers,elasticReactions,redundant,residual,free,modalBasis,statistics:{...solved.statistics,stepCounts,physicalDof:nd,reducedDof:dimension,independentConstraintCount:elimination.length,freeDof:free.length}};
 }
}
