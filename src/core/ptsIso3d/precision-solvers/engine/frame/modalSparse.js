import {sparseMatrix,addSparse,sparseMultiply} from './sparseLdl.js';
import {dot,matrix} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/stiffness3d.js';
// Reusable SPD sparse factorization in scaled coordinates. Factorization is independent
// of the right hand side, allowing a complete subspace to use one factor.
export function factorModalStiffness(rows,tol=1e-13){
 const n=rows.length,d=rows.map((r,i)=>Math.sqrt(r.get(i)??0));
 if(d.some(v=>!(v>0)))throw Error('Nonpositive modal stiffness diagonal.');
 const a=sparseMatrix(n);
 for(let i=0;i<n;i++)for(const [j,v] of rows[i])addSparse(a,i,j,v/d[i]/d[j]);
 const active=new Set(Array.from({length:n},(_,i)=>i)),steps=[];
 while(active.size){
  let p=-1,degree=Infinity;for(const i of active)if(a[i].size<degree){p=i;degree=a[i].size;if(degree===1)break;}
  const pivot=a[p].get(p)??0;if(!(pivot>tol))throw Error('Modal stiffness is singular or nonpositive.');
  const neighbors=[...a[p]].filter(([j])=>j!==p&&active.has(j));
  steps.push({p,pivot,neighbors});
  for(const [i,vi] of neighbors){a[i].delete(p);for(const [j,vj] of neighbors)addSparse(a,i,j,-vi*vj/pivot);}
  a[p].clear();active.delete(p);
 }
 return {factorNonzeros:steps.reduce((s,e)=>s+1+e.neighbors.length,0),solve(rhs){
  const b=rhs.map((v,i)=>v/d[i]),x=Array(n).fill(0);
  for(const {p,pivot,neighbors} of steps)for(const [j,v] of neighbors)b[j]-=v*b[p]/pivot;
  for(let i=steps.length-1;i>=0;i--){const {p,pivot,neighbors}=steps[i];x[p]=(b[p]-neighbors.reduce((s,[j,v])=>s+v*x[j],0))/pivot;}
  return x.map((v,i)=>v/d[i]);
 }};
}
export function sparseProject(A,basis,n,sparse){
 const out=sparseMatrix(n);
 for(let i=0;i<basis.length;i++)for(const [j,k] of (sparse?A[i]:A[i].entries()))if(k!==0)for(const [a,v] of basis[i])for(const [b,w] of basis[j])addSparse(out,a,b,v*k*w);
 return out;
}
function orthogonalize(vectors,M){
 const q=[],mq=[];
 for(let v of vectors){
  v=[...v];const original=sparseMultiply(M,v),initial=dot(v,original);
  for(let pass=0;pass<2;pass++)for(let j=0;j<q.length;j++){const c=dot(v,mq[j]);v=v.map((x,i)=>x-c*q[j][i]);}
  const w=sparseMultiply(M,v),m=dot(v,w);
  if(!(m>Math.max(0,initial)*1e-22)||!Number.isFinite(m))continue;
  const d=Math.sqrt(m);q.push(v.map(x=>x/d));mq.push(w.map(x=>x/d));
 }
 return q;
}
export function solveSparseModes(K,M,{count=6,subspaceSize,maxIterations=100,residualTolerance=1e-5,pivotTolerance=1e-13}={},eigenSymmetric){
 const n=K.length,p=Math.min(n,subspaceSize??Math.max(count+8,2*count));
 if(!Number.isInteger(p)||p<count||!Number.isInteger(maxIterations)||maxIterations<1||!(residualTolerance>0))throw Error('Invalid modal iteration settings.');
 const factor=factorModalStiffness(K,pivotTolerance);
 // Deterministic non-axis-aligned seeds; diagonal mass scaling avoids overwhelming
 // translation coordinates with rotational units.
 const diagonal=M.map((r,i)=>Math.sqrt(r.get(i)??0));
 const seeds=Array.from({length:p},(_,j)=>Array.from({length:n},(_,i)=>diagonal[i]>0?(Math.sin((i+1)*(j+1)*1.61803398875)+Math.cos((i+2)*(j+3)*.754877666))/diagonal[i]:0));
 let Q=orthogonalize(seeds,M);if(!Q.length)throw Error('No positive dynamic mass in free coordinates.');
 let modes=[],converged=false,iterations=0;
 for(let iteration=0;iteration<maxIterations;iteration++){
  iterations=iteration+1;
  Q=orthogonalize(Q.map(v=>factor.solve(sparseMultiply(M,v))),M);
  if(!Q.length)throw Error('Modal subspace lost rank.');
  const kq=Q.map(q=>sparseMultiply(K,q)),H=Q.map(a=>kq.map(b=>dot(a,b)));
  for(let i=0;i<H.length;i++)for(let j=i+1;j<H.length;j++)H[i][j]=H[j][i]=(H[i][j]+H[j][i])/2;
  const eig=eigenSymmetric(H,100,1e-13),order=eig.eigenvalues.map((lambda,i)=>({lambda,i})).sort((a,b)=>a.lambda-b.lambda);
  Q=order.map(({i})=>Array.from({length:n},(_,k)=>Q.reduce((s,q,j)=>s+q[k]*eig.vectors[j][i],0)));
  modes=order.slice(0,count).map(({lambda},i)=>{
   const q=Q[i],k=sparseMultiply(K,q),m=sparseMultiply(M,q),diff=k.map((v,j)=>v-lambda*m[j]);
   const norm=v=>Math.sqrt(dot(v,v));return {lambda,q,quadratic:{stiffness:dot(q,k),mass:dot(q,m)},residual:norm(diff)/Math.max(norm(k),Math.abs(lambda)*norm(m),1e-30)};
  });
  if(modes.length===Math.min(count,Q.length)&&modes.every(m=>m.lambda>0&&m.residual<=residualTolerance)){converged=true;break;}
 }
 return {modes,converged,iterations,subspaceDimension:Q.length,factorNonzeros:factor.factorNonzeros};
}
