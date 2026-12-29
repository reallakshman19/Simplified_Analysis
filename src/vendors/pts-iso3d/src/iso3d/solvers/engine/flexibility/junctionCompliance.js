// Exact coincident-node complementary flexibility; no surrogate beam or length.
import {validateJunctionStiffness} from '../frame/junctionMechanics.js';
import {axesTransform3d} from '../frame/stiffness3d.js';
import {dot,finite,norm,sub} from './vector.js';
export function compileJoint(j,a,b,tol=1e-10){
 if(!finite(j.axis,3)||norm(sub(a,b))>1e-6)throw Error(j.id+': junction requires explicit axis and coincident nodes.');
 const K=validateJunctionStiffness(j.stiffness),{R}=axesTransform3d(j.axis,j.planeNormal);
 // Unit-scaled PSD pivoting determines independent physical force directions.
 const D=K.map((r,i)=>Math.sqrt(r[i])||1),A=K.map((r,i)=>r.map((v,k)=>v/D[i]/D[k]));
 const residual=A.map(r=>r.slice()),active=[],remaining=new Set([0,1,2,3,4,5]);
 while(remaining.size){const p=[...remaining].reduce((a,b)=>residual[a][a]>=residual[b][b]?a:b),v=residual[p][p];
  if(v<=tol)break;
  active.push(p);remaining.delete(p);
  for(const i of remaining)for(const k of remaining)residual[i][k]-=residual[i][p]*residual[p][k]/v;
 }
 const n=active.length,B=active.map((i,k)=>[...active.map(j=>A[i][j]),...active.map((_,l)=>k===l?1:0)]);
 for(let i=0;i<n;i++){const pivot=B[i][i];if(!(pivot>tol))throw Error(j.id+': singular independent stiffness subspace.');B[i]=B[i].map(v=>v/pivot);for(let k=0;k<n;k++)if(k!==i){const f=B[k][i];B[k]=B[k].map((v,l)=>v-f*B[i][l]);}}
 const C=K.map(r=>r.map(()=>0));active.forEach((i,k)=>active.forEach((j,l)=>C[i][j]=B[k][n+l]/D[i]/D[j]));
 // Range(K) columns: these alone may transfer forces. C gives a valid
 // complementary gradient on that range, not a unique released displacement.
 const global=v=>[...([0,1,2].map(i=>R.reduce((s,r,k)=>s+r[i]*v[k],0))),...([0,1,2].map(i=>R.reduce((s,r,k)=>s+r[i]*v[k+3],0)))];
 const wrenchBasis=n===6?null:active.map(i=>global(K.map(r=>r[i]/D[i])));
 return {C,R,rank:n,wrenchBasis};
}
export function jointMotion(j,w){
 const local=[...j.R.map(r=>dot(r,w.slice(0,3))),...j.R.map(r=>dot(r,w.slice(3)))],d=j.C.map(r=>dot(r,local));
 const global=part=>[0,1,2].map(i=>j.R.reduce((sum,r,k)=>sum+r[i]*part[k],0));
 return [...global(d.slice(0,3)),...global(d.slice(3))];
}
export function jointDot(j,a,b){return dot(a,jointMotion(j,b));}
