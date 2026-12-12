import {minDegreeQueue} from './minDegreeQueue.js';
// Symmetric row-map assembly and scaled sparse LDL elimination, no dense global matrix.
export function sparseMatrix(n){return Array.from({length:n},()=>new Map());}
export function addSparse(rows,i,j,v){if(v===0)return;const r=rows[i],next=(r.get(j)??0)+v;if(next===0)r.delete(j);else r.set(j,next);}
export function sparseMultiply(rows,x){return rows.map(r=>{let s=0;for(const [j,v] of r)s+=v*x[j];return s;});}
export function solveSparseSystem(rows,rhs,free,fixed,springs,{pivotTolerance=1e-13}={}){
 const n=free.length,u=Array(rows.length).fill(0);for(const [i,v] of fixed)u[i]=v;
 const index=new Map(free.map((d,i)=>[d,i])),d=free.map(i=>Math.sqrt((rows[i].get(i)??0)+springs[i]));
 if(d.some(v=>!(v>0)))throw Error('Unrestrained or zero-stiffness DOF.');
 const a=sparseMatrix(n),b=free.map((i,k)=>{let f=rhs[i];for(const [j,v] of rows[i]){if(fixed.has(j))f-=v*fixed.get(j);else if(index.has(j)){const l=index.get(j);addSparse(a,k,l,v/d[k]/d[l]);}}addSparse(a,k,k,springs[i]/d[k]**2);return f/d[k];});
 const active=new Set(free.map((_,i)=>i)),queue=minDegreeQueue(a.map(r=>r.size)),steps=[];let peak=a.reduce((s,r)=>s+r.size,0),entries=peak;
 // Choose minimum current graph degree; stable tie break by original DOF.
 while(active.size){
  const p=queue.pop();
  const pivot=a[p].get(p)??0;if(!Number.isFinite(pivot)||pivot<=pivotTolerance)throw Error('Singular or ill-conditioned frame: check physical supports.');
  const neighbors=[...a[p]].filter(([j])=>j!==p&&active.has(j)),factors=neighbors.map(([j,v])=>[j,v/pivot]);
  steps.push({p,pivot,rhs:b[p],neighbors});
  for(const [i,li] of factors){
   b[i]-=li*b[p];if(a[i].delete(p))entries--;
   for(const [j,v] of neighbors){const had=a[i].has(j);addSparse(a,i,j,-li*v);entries+=Number(a[i].has(j))-Number(had);}
  }
  entries-=a[p].size;a[p].clear();active.delete(p);for(const [i] of factors)queue.update(i,a[i].size);peak=Math.max(peak,entries);
 }
 const x=Array(n).fill(0);for(let k=steps.length-1;k>=0;k--){const {p,pivot,rhs,neighbors}=steps[k];let v=rhs;for(const [j,c] of neighbors)v-=c*x[j];x[p]=v/pivot;}
 for(let i=0;i<n;i++)u[free[i]]=x[i]/d[i];
 return {u,statistics:{algorithm:'sparse-scaled-LDL-min-degree',assembledNonzeros:rows.reduce((s,r)=>s+r.size,0),peakReducedNonzeros:peak,factorNonzeros:steps.reduce((s,r)=>s+r.neighbors.length+1,0),denseEquivalentEntries:rows.length**2}};
}
