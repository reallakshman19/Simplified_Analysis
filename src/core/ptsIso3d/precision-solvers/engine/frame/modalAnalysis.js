import {sparseMatrix,addSparse,sparseMultiply} from './sparseLdl.js';
import {sparseProject,solveSparseModes} from './modalSparse.js';
import {matrix,matMul,transpose,mv,dot} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/stiffness3d.js';
const finite=Number.isFinite,zero=n=>Array(n).fill(0),norm=v=>Math.hypot(...v);
export function beamConsistentMass(L,massKg,polarRadiusSquaredMm2){
 if(!(L>0&&finite(massKg)&&massKg>=0&&finite(polarRadiusSquaredMm2)&&polarRadiusSquaredMm2>=0))throw Error('Invalid beam mass parameters.');
 const m=massKg/1000,M=matrix(12);
 for(const [a,b,f] of [[0,6,m/6],[3,9,m*polarRadiusSquaredMm2/6]]){M[a][a]+=2*f;M[b][b]+=2*f;M[a][b]+=f;M[b][a]+=f;}
 const B=[[156,22*L,54,-13*L],[22*L,4*L*L,13*L,-3*L*L],[54,13*L,156,-22*L],[-13*L,-3*L*L,-22*L,4*L*L]];
 for(const [ids,s] of [[[1,5,7,11],[1,1,1,1]],[[2,4,8,10],[1,-1,1,-1]]])for(let i=0;i<4;i++)for(let j=0;j<4;j++)M[ids[i]][ids[j]]+=m*B[i][j]*s[i]*s[j]/420;
 return M;
}
export function addPointMass(M,offset,massKg,inertiaKgMm2=[0,0,0],r=[0,0,0],sparse=false){
 if(!finite(massKg)||massKg<0||!Array.isArray(inertiaKgMm2)||inertiaKgMm2.length!==3||!inertiaKgMm2.every(v=>finite(v)&&v>=0)||!r.every(finite))throw Error('Invalid point mass/inertia.');
 const [x,y,z]=r,B=[[1,0,0,0,z,-y],[0,1,0,-z,0,x],[0,0,1,y,-x,0]];
 const add=(i,j,v)=>{if(sparse)addSparse(M,offset+i,offset+j,v);else M[offset+i][offset+j]+=v;};
 for(let i=0;i<6;i++)for(let j=0;j<6;j++)add(i,j,massKg/1000*B.reduce((s,row)=>s+row[i]*row[j],0));
 for(let i=0;i<3;i++)add(3+i,3+i,inertiaKgMm2[i]/1000);
}
function project(A,basis,n,sparse=false){
 const out=matrix(n);
 for(let i=0;i<basis.length;i++)for(const [j,k] of (sparse?A[i]:A[i].entries()))if(k!==0)for(const [a,v] of basis[i])for(const [b,w] of basis[j])out[a][b]+=v*k*w;
 return out;
}
function cholesky(A){
 const n=A.length,L=matrix(n);
 for(let i=0;i<n;i++)for(let j=0;j<=i;j++){let a=A[i][j];for(let k=0;k<j;k++)a-=L[i][k]*L[j][k];if(i===j){if(!(a>1e-13))throw Error('Mass matrix is rank deficient or nonpositive; supply missing inertia or use a model without massless dependent modes.');L[i][j]=Math.sqrt(a);}else L[i][j]=a/L[j][j];}
 return L;
}
function lowerInverse(L){const n=L.length,X=matrix(n);for(let i=0;i<n;i++){X[i][i]=1/L[i][i];for(let j=0;j<i;j++){let s=0;for(let k=j;k<i;k++)s+=L[i][k]*X[k][j];X[i][j]=-s/L[i][i];}}return X;}
function eigenSymmetric(A,maxSweeps,tol){
 const n=A.length,V=matrix(n);for(let i=0;i<n;i++)V[i][i]=1;
 const scale=Math.max(1,...A.map((r,i)=>Math.abs(r[i])));let converged=false,sweeps=0;
 for(let sweep=0;sweep<maxSweeps;sweep++){sweeps=sweep+1;let peak=0;
  for(let p=0;p<n-1;p++)for(let q=p+1;q<n;q++){const apq=A[p][q];peak=Math.max(peak,Math.abs(apq));if(Math.abs(apq)<=tol*Math.max(1,Math.sqrt(Math.abs(A[p][p]*A[q][q]))))continue;
   const tau=(A[q][q]-A[p][p])/(2*apq),t=(tau<0?-1:1)/(Math.abs(tau)+Math.hypot(1,tau)),c=1/Math.hypot(1,t),s=t*c;
   const pp=A[p][p],qq=A[q][q];A[p][p]=pp-t*apq;A[q][q]=qq+t*apq;A[p][q]=A[q][p]=0;
   for(let k=0;k<n;k++){if(k!==p&&k!==q){const x=A[k][p],y=A[k][q];A[k][p]=A[p][k]=c*x-s*y;A[k][q]=A[q][k]=s*x+c*y;}const x=V[k][p],y=V[k][q];V[k][p]=c*x-s*y;V[k][q]=s*x+c*y;}
  }
  if(peak<=tol*scale){converged=true;break;}
 }
 return {eigenvalues:A.map((r,i)=>r[i]),vectors:V,converged,sweeps};
}
// Eliminate exactly zero-mass coordinates with a positive stiffness block; preserve the
// physical modal reconstruction. General rank-deficient nonzero mass matrices are reported.
function condenseMassless(K,M){
 const n=M.length,live=[],dead=[];
 for(let i=0;i<n;i++)(M[i].every(v=>v===0)?dead:live).push(i);
 if(!live.length)throw Error('No dynamic mass in free coordinates.');
 const T=Array.from({length:n},()=>zero(live.length));live.forEach((i,j)=>T[i][j]=1);
 if(dead.length){
  const D=dead.map(i=>Math.sqrt(K[i][i]));
  if(D.some(v=>!(v>0)))throw Error('Unrestrained massless modal coordinate.');
  const A=dead.map((i,j)=>dead.map((k,l)=>K[i][k]/(D[j]*D[l]))),L=cholesky(A),X=lowerInverse(L),inv=matMul(transpose(X),X);
  for(let j=0;j<live.length;j++){const b=dead.map((i,k)=>-K[i][live[j]]/D[k]),v=mv(inv,b);dead.forEach((i,k)=>T[i][j]=v[k]/D[k]);}
 }
 return {K:matMul(matMul(transpose(T),K),T),M:matMul(matMul(transpose(T),M),T),T,removed:dead.length};
}
export function solveFrameModes({K,M,spring,useSparse,massSparse=false,basis,nodes,contact,options={}}){
 const warnings=['Linearized modes about the solved restraint/contact state; no geometric prestress, pressure stiffening, fluid-acoustic modes or dynamic friction tangent.'];
 try{
  const n=basis.reduce((n,row)=>row.reduce((m,[i])=>Math.max(m,i+1),n),0);
  const maxDof=options.maxDof??180,count=options.count??6;
  if(!Number.isInteger(count)||count<1||!Number.isInteger(maxDof)||maxDof<1)throw Error('Invalid modal settings.');
  if(n===0)throw Error('No unconstrained modal coordinates.');
  const algorithm=options.algorithm??'auto';
  if(!['auto','dense','sparse'].includes(algorithm))throw Error('Unknown modal algorithm.');
  const useIterative=algorithm==='sparse'||(algorithm==='auto'&&n>maxDof);
  if(algorithm==='dense'&&n>maxDof)throw Error('Dense modal solver size '+n+' exceeds configured maximum '+maxDof+'; select auto or sparse.');
  if(contact?.records?.some(c=>c.mode==='SLIP'))warnings.push('Sliding bearings use frozen normal contact and zero tangential stiffness.');
  if(contact?.records?.length&&!contact.converged)warnings.push('Contact state not converged; modes from retained last tangent only.');
  if(useIterative){
   const kr=sparseProject(K,basis,n,useSparse),mr=sparseProject(M,basis,n,massSparse);
   for(let i=0;i<basis.length;i++)if(spring[i])for(const [a,v] of basis[i])for(const [b,w] of basis[i])addSparse(kr,a,b,v*spring[i]*w);
   const solved=solveSparseModes(kr,mr,{...options,count:Math.min(count,n)},eigenSymmetric),modes=solved.modes.filter(m=>m.lambda>0).map((m,i)=>formatMode(m.lambda,m.q,m.residual,i,basis,nodes,M,massSparse,1,i,m.quadratic));
   if(!solved.converged)warnings.push('Sparse modal iteration retained unconverged Ritz modes; inspect residuals.');
   return {status:solved.converged&&modes.length===Math.min(count,solved.subspaceDimension)&&contact?.converged!==false?'CALCULATED':'PARTIAL',modes,warnings,freeDof:n,iterations:solved.iterations,subspaceDimension:solved.subspaceDimension,factorNonzeros:solved.factorNonzeros,algorithm:'SPARSE_SHIFT_INVERT_SUBSPACE',basis:'CONSISTENT_EULER_BERNOULLI_MASS_FROZEN_CONTACT'};
  }
  const kr=project(K,basis,n,useSparse),mr=project(M,basis,n,massSparse);
  for(let i=0;i<basis.length;i++)if(spring[i])for(const [a,v] of basis[i])for(const [b,w] of basis[i])kr[a][b]+=v*spring[i]*w;
  const reduced=condenseMassless(kr,mr),D=reduced.M.map((r,i)=>Math.sqrt(r[i]));
  if(D.some(v=>!(v>0)))throw Error('Nonpositive modal mass.');
  const Ks=reduced.K.map((r,i)=>r.map((v,j)=>v/(D[i]*D[j]))),Ms=reduced.M.map((r,i)=>r.map((v,j)=>v/(D[i]*D[j])));
  const inv=lowerInverse(cholesky(Ms)),H=matMul(matMul(inv,Ks),transpose(inv)),eig=eigenSymmetric(H,options.maxSweeps??80,options.tolerance??1e-12);
  const candidates=eig.eigenvalues.map((lambda,i)=>({lambda,i})).sort((a,b)=>a.lambda-b.lambda),modes=[];
  for(const {lambda,i} of candidates.slice(0,count)){
   if(!(lambda>0&&finite(lambda))){warnings.push('Nonpositive modal eigenvalue '+lambda+'; mechanism or unstable stiffness.');continue;}
   const z=eig.vectors.map(r=>r[i]),v=mv(transpose(inv),z).map((x,j)=>x/D[j]),q=mv(reduced.T,v),mass=dot(q,mv(mr,q)),kq=mv(kr,q),mq=mv(mr,q);
   const residual=norm(kq.map((x,j)=>x-lambda*mq[j]))/Math.max(norm(kq),Math.abs(lambda)*norm(mq),1e-30);
   modes.push(formatMode(lambda,q,residual,i,basis,nodes,M,massSparse,mass,modes.length,{stiffness:dot(q,kq),mass:dot(q,mq)}));
  }
  if(!eig.converged)warnings.push('Modal Jacobi iteration did not converge.');
  const bad=modes.some(m=>m.residual>(options.residualTolerance??1e-5));
  if(bad)warnings.push('One or more eigenpair residuals exceed configured tolerance.');
  return {status:modes.length&&eig.converged&&!bad&&modes.length===Math.min(count,candidates.length)&&contact?.converged!==false?'CALCULATED':'PARTIAL',modes,warnings,freeDof:n,dynamicDof:reduced.M.length,masslessCondensed:reduced.removed,sweeps:eig.sweeps,algorithm:'DENSE_CHOLESKY_JACOBI',basis:'CONSISTENT_EULER_BERNOULLI_MASS_FROZEN_CONTACT'};
 }catch(e){return {status:'PARTIAL',modes:[],warnings:[...warnings,e.message]};}
}

function formatMode(lambda,q,residual,index,basis,nodes,M,massSparse,mass=1,ordinal=index,quadratic=null){
 const physical=basis.map(r=>r.reduce((s,[j,a])=>s+a*q[j],0)),maxU=nodes.reduce((m,_,j)=>Math.max(m,norm(physical.slice(6*j,6*j+3))),0),multiply=v=>massSparse?sparseMultiply(M,v):mv(M,v);
 const modalMass=dot(physical,multiply(physical)),participation=[0,1,2].map(axis=>{const influence=physical.map((_,j)=>j%6===axis?1:0),gamma=dot(physical,multiply(influence))/modalMass;return {factor:gamma,effectiveMassKg:gamma*gamma*modalMass*1000};});
 const frequencyHz=Math.sqrt(lambda)/(2*Math.PI);
 return {mode:ordinal+1,eigenvalue:lambda,frequencyHz,periodSec:1/frequencyHz,residual,quadratic,rayleighEigenvalue:quadratic?.mass>0?quadratic.stiffness/quadratic.mass:null,massNormalized:modalMass,shapeScale:maxU>0?maxU:1,participation,shape:Object.fromEntries(nodes.map((node,j)=>[node.id,physical.slice(6*j,6*j+6).map(x=>maxU>0?x/maxU:x)]))};
}
