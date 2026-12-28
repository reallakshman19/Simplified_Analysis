import {degreeQueue} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/degreeQueue.js';
import {refineFactoredSolution} from './linearRefinement.js';
import { sparseMatrix,addSparse } from './sparseLdl.js';
// Factorization is independent of RHS and prescribed displacement values.
function sparseFactor(K,free,spring,tol){
  const index=new Map(free.map((v,i)=>[v,i])),n=free.length;
  const scale=free.map(i=>Math.sqrt((K[i].get(i)??0)+spring[i]));
  if(scale.some(v=>!(v>0)))throw Error('Unrestrained or zero-stiffness DOF.');
  const a=sparseMatrix(n);
  free.forEach((i,k)=>{for(const [j,v] of K[i])if(index.has(j))addSparse(a,k,index.get(j),v/scale[k]/scale[index.get(j)]);addSparse(a,k,k,spring[i]/scale[k]**2);});
  const active=degreeQueue(a),steps=[];
  let entries=a.reduce((s,r)=>s+r.size,0),peak=entries;
  while(active.size){
    const p=active.pop();
    const pivot=a[p].get(p)??0;if(!Number.isFinite(pivot)||pivot<=tol)throw Error('Singular or ill-conditioned frame: check physical supports.');
    const neighbors=[...a[p]].filter(([j])=>j!==p&&active.has(j));
    const factors=neighbors.map(([j,v])=>[j,v/pivot]);steps.push({p,pivot,neighbors,factors});
    for(const [i,l] of factors){
      if(a[i].delete(p))entries--;
      for(const [j,v] of neighbors){const had=a[i].has(j);addSparse(a,i,j,-l*v);entries+=Number(a[i].has(j))-Number(had);}
    }
    entries-=a[p].size;a[p].clear();for(const [i] of neighbors)active.update(i);peak=Math.max(peak,entries);
  }
  return {scale,solve(b){
    const x=Array(n).fill(0);
    for(const {p,factors} of steps)for(const [i,l] of factors)b[i]-=l*b[p];
    for(let k=steps.length-1;k>=0;k--){const {p,pivot,neighbors}=steps[k];x[p]=(b[p]-neighbors.reduce((s,[j,v])=>s+v*x[j],0))/pivot;}
    return x;
  },statistics:{algorithm:'sparse-scaled-LDL-min-degree',assembledNonzeros:K.reduce((s,r)=>s+r.size,0),peakReducedNonzeros:peak,factorNonzeros:steps.reduce((s,r)=>s+r.neighbors.length+1,0),denseEquivalentEntries:K.length**2}};
}
function denseFactor(K,free,spring,tol){
  const n=free.length,scale=free.map(i=>Math.sqrt(K[i][i]+spring[i]));
  if(scale.some(v=>!(v>0)))throw Error('Unrestrained or zero-stiffness DOF.');
  const a=free.map((i,k)=>free.map((j,l)=>(K[i][j]+(i===j?spring[i]:0))/scale[k]/scale[l]));
  const swaps=[];
  for(let i=0;i<n;i++){
    let p=i;for(let j=i+1;j<n;j++)if(Math.abs(a[j][i])>Math.abs(a[p][i]))p=j;
    if(!Number.isFinite(a[p][i])||Math.abs(a[p][i])<tol)throw Error('Singular or ill-conditioned frame: check physical supports.');
    swaps.push(p);[a[p],a[i]]=[a[i],a[p]];
    for(let j=i+1;j<n;j++){a[j][i]/=a[i][i];for(let k=i+1;k<n;k++)a[j][k]-=a[j][i]*a[i][k];}
  }
  return {scale,solve(b){
    for(let i=0;i<n;i++){const p=swaps[i];[b[p],b[i]]=[b[i],b[p]];}
    for(let i=0;i<n;i++)for(let j=0;j<i;j++)b[i]-=a[i][j]*b[j];
    const x=Array(n).fill(0);
    for(let i=n-1;i>=0;i--){let v=b[i];for(let j=i+1;j<n;j++)v-=a[i][j]*x[j];x[i]=v/a[i][i];}
    return x;
  },statistics:{algorithm:'dense-scaled-pivoted',denseEquivalentEntries:K.length**2}};
}
export function createReusableFrameSolver(K,{sparse=false,pivotTolerance=1e-13,cacheSize=16}={}){
  if(!Number.isInteger(cacheSize)||cacheSize<0||cacheSize>256)throw Error('Invalid factorization cache size.');
  const cache=new Map(),metrics={factorizations:0,reusedFactorizations:0,linearSolves:0,evictions:0};
  function solve(rhs,fixed,spring){
    metrics.linearSolves++;
    const free=Array.from({length:K.length},(_,i)=>i).filter(i=>!fixed.has(i)),u=Array(K.length).fill(0);
    for(const [i,v] of fixed)u[i]=v;
    if(!free.length)return {u,statistics:{algorithm:'trivial-all-fixed',...metrics}};
    const key=JSON.stringify([free,free.map(i=>spring[i])]);let factor=cache.get(key);
    if(factor){metrics.reusedFactorizations++;cache.delete(key);cache.set(key,factor);}
    else{
      factor=(sparse?sparseFactor:denseFactor)(K,free,spring,pivotTolerance);metrics.factorizations++;
      if(cacheSize){cache.set(key,factor);if(cache.size>cacheSize){cache.delete(cache.keys().next().value);metrics.evictions++;}}
    }
    const b=free.map((i,k)=>{
      let f=rhs[i];if(sparse){for(const [j,v] of K[i])if(fixed.has(j))f-=v*fixed.get(j);}
      else for(const [j,v] of fixed)f-=K[i][j]*v;
      return f/factor.scale[k];
    });
    const x=factor.solve(b);free.forEach((d,i)=>u[d]=x[i]/factor.scale[i]);
    const refined=refineFactoredSolution({K,rhs,spring,free,u,factor,sparse});
    return {u:refined.u,statistics:{...factor.statistics,...metrics,linearRefinement:refined.refinement}};
  }
  return {solve,metrics};
}
