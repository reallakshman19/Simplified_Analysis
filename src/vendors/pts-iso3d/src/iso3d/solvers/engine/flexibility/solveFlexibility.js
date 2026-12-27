// Physical force-method solver. N, mm, MPa. No displacement stiffness assembly or mesh.
// Explicit project contract: nodes {id,xyz,load?,supports?}; members {id,a,b,section,arc?,q?,thermalStrain?,rigid?}.
// Loads are global N/Nmm; q is global N/mm; support values mm/rad, stiffness N/mm or Nmm/rad.
// Omitted load terms mean no such load applied, not a resolved physical material or mass property.
import {add,sub,scale,dot,cross,norm,zeros,matrix,finite} from './vector.js';
import {physicalPath,physicalSection,sectionWrench,complianceDot,distributedWrench} from './physicalMember.js';
const AXES=["x","y","z","rx","ry","rz"];
import {quadrature,memberRecord,memberIncrement} from './recovery.js';
import {jointDot} from './junctionCompliance.js';
import {sparseReleasedEquilibrium} from './sparseReleasedEquilibrium.js';
import {solveRootedForest} from './rootedForest.js';
import {solveAnchoredRedundants} from './anchoredRedundants.js';

function eliminate(B,d,tol){
 const m=B.length,n=B[0]?.length??0,A=B.map((row,i)=>[...row,d[i]]),T=matrix(m,m),piv=[];
 for(let i=0;i<m;i++)T[i][i]=1;
 let k=0;
 for(let j=0;j<n&&k<m;j++){
  let p=k;for(let i=k+1;i<m;i++)if(Math.abs(A[i][j])>Math.abs(A[p][j]))p=i;
  if(Math.abs(A[p][j])<=tol)continue;
  [A[k],A[p]]=[A[p],A[k]];[T[k],T[p]]=[T[p],T[k]];
  const v=A[k][j];A[k]=scale(A[k],1/v);T[k]=scale(T[k],1/v);
  for(let i=0;i<m;i++)if(i!==k){const f=A[i][j];if(f!==0){A[i]=sub(A[i],scale(A[k],f));T[i]=sub(T[i],scale(T[k],f));}}
  piv.push(j);k++;
 }
 const inconsistent=A.slice(k).some(row=>Math.abs(row[n])>tol*Math.max(1,...d.map(Math.abs)));
 const particular=zeros(n);piv.forEach((j,i)=>particular[j]=A[i][n]);
 const free=Array.from({length:n},(_,i)=>i).filter(i=>!piv.includes(i));
 const basis=free.map(j=>{const v=zeros(n);v[j]=1;piv.forEach((p,i)=>v[p]=-A[i][j]);return v;});
 return {rank:k,piv,T,particular,basis,inconsistent};
}

function solvePositive(A,b,tol){
 if(!b.length)return [];
 const D=A.map((row,i)=>Math.sqrt(row[i]));
 if(D.some(v=>!Number.isFinite(v)||v<=0))return null;
 const C=A.map((row,i)=>row.map((v,j)=>v/D[i]/D[j])),L=matrix(b.length,b.length);
 for(let i=0;i<b.length;i++)for(let j=0;j<=i;j++){
  let v=C[i][j];for(let k=0;k<j;k++)v-=L[i][k]*L[j][k];
  if(i===j){if(v<=tol)return null;L[i][j]=Math.sqrt(v);}else L[i][j]=v/L[j][j];
 }
 const y=zeros(b.length),x=zeros(b.length);
 for(let i=0;i<b.length;i++){let v=b[i]/D[i];for(let j=0;j<i;j++)v-=L[i][j]*y[j];y[i]=v/L[i][i];}
 for(let i=b.length-1;i>=0;i--){let v=y[i];for(let j=i+1;j<b.length;j++)v-=L[j][i]*x[j];x[i]=v/L[i][i];}
 return x.map((v,i)=>v/D[i]);
}

function compileProject(project,tol){
 if(project.units!=="N-mm-MPa")throw Error("Explicit units N-mm-MPa required");
 if(!Array.isArray(project.nodes)||!project.nodes.length||!Array.isArray(project.members)||!project.members.length)throw Error("Nodes and physical members required");
 const nodes=project.nodes,byId=new Map();
 nodes.forEach((n,i)=>{if(typeof n.id!=="string"||!n.id||byId.has(n.id)||!finite(n.xyz,3))throw Error("Invalid or duplicate node");byId.set(n.id,i);if(n.load!==undefined&&!finite(n.load,6))throw Error(n.id+": invalid load");});
 const ids=new Set(),members=project.members.map((m,i)=>{
  if(typeof m.id!=="string"||!m.id||ids.has(m.id)||!byId.has(m.a)||!byId.has(m.b)||m.a===m.b)throw Error("Invalid or duplicate physical member");
  ids.add(m.id);const ai=byId.get(m.a),bi=byId.get(m.b),a=nodes[ai].xyz,b=nodes[bi].xyz,path=physicalPath(m,a,b,tol);
  const q=m.q??[0,0,0],strain=m.thermalStrain??0;
  if(!finite(q,3)||!Number.isFinite(strain))throw Error(m.id+": invalid load or thermal strain");
  if(m.rigid===true&&strain!==0)throw Error(m.id+": rigid member thermal strain unsupported");
  if(m.rigid!==true&&!m.junction){physicalSection(m,0);physicalSection(m,1);}
  const points=m.pointLoads??[],variation=m.qVariation;
  if(!Array.isArray(points)||points.some(l=>!Number.isFinite(l.stationMm)||l.stationMm<0||l.stationMm>path.L||!finite(l.forceN,3)||!finite(l.momentNmm,3)))throw Error(m.id+': invalid physical point load');
  if(variation&&(!Array.isArray(variation)||variation.length!==3||variation.some(v=>!finite(v,2))||m.arc))throw Error(m.id+': invalid straight distributed variation');
  return {m,i,ai,bi,a,b,path,q,strain,points,variation};
 });
 const Lref=Math.max(1,...members.map(m=>m.path.L)),supports=[];
 for(let i=0;i<nodes.length;i++)for(const [axis,s] of Object.entries(nodes[i].supports??{})){
  const d=AXES.indexOf(axis);
  if(d<0||!s||!Number.isFinite(s.value)||s.stiffness!==undefined&&!(Number.isFinite(s.stiffness)&&s.stiffness>0))throw Error(nodes[i].id+": invalid support "+axis);
  supports.push({i,d,value:s.value,stiffness:s.stiffness,id:nodes[i].id,axis});
 }
 return {nodes,members,Lref,supports};
}

function equilibrium(c){
 const {nodes,members,Lref,supports}=c,m=nodes.length*6,n=members.length*6+supports.length,B=matrix(m,n),d=zeros(m);
 const factor=i=>i<3?1:Lref;
 nodes.forEach((node,i)=>{(node.load??zeros(6)).forEach((v,j)=>d[i*6+j]=-v/factor(j));});
 for(const el of members){
  const {i,ai,bi,a,b,q,path,points,variation}=el,col=6*i;
  for(let j=0;j<6;j++){B[6*ai+j][col+j]=1;B[6*bi+j][col+j]=-1;}
  for(let j=0;j<3;j++){const e=zeros(3);e[j]=1;const m=cross(sub(b,a),e);for(let k=0;k<3;k++)B[6*bi+3+k][col+j]=m[k]/Lref;}
  const end=path.point(path.L),w=distributedWrench(path,q,variation,path.L,end);let Q=w.slice(0,3),M=w.slice(3);
  for(const l of points){Q=add(Q,l.forceN);M=add(M,add(l.momentNmm,cross(sub(path.point(l.stationMm),end),l.forceN)));}
  [...Q,...M].forEach((v,j)=>d[6*bi+j]-=v/factor(j));
 }
 supports.forEach((s,j)=>B[s.i*6+s.d][members.length*6+j]=1);
 return {B,d};
}

// Eliminate released wrench directions before equilibrium elimination.
function reducedEquilibrium(c,B,d){
 const columns=[],n=B[0].length;
 for(const el of c.members){
  const basis=el.m.junction?.wrenchBasis;
  if(basis!==null&&basis!==undefined){for(const w of basis){const v=w.map((x,i)=>i<3?x:x/c.Lref),m=norm(v);if(m>0)columns.push(v.map((x,i)=>[6*el.i+i,x/m]));}}
  else for(let i=0;i<6;i++)columns.push([[6*el.i+i,1]]);
 }
 for(let j=6*c.members.length;j<n;j++)columns.push([[j,1]]);
 const expand=y=>{const x=zeros(n);columns.forEach((col,j)=>col.forEach(([i,v])=>x[i]+=v*y[j]));return x;};
 const project=x=>columns.map(col=>col.reduce((s,[i,v])=>s+v*x[i],0));
 return {B:B.map(project),d,expand,project};
}
function wrenchFrom(x,i,Lref){return x.slice(6*i,6*i+6).map((v,j)=>j<3?v:v*Lref);}

function complementary(c,part,basis,gradientOnly=false){
 const k=basis.length,H=gradientOnly?null:matrix(k,k),g=zeros(k);
 for(const el of c.members){
  if(el.m.rigid===true)continue;
  const {i,a,path,q,strain,m,points,variation}=el;
  const wp=wrenchFrom(part,i,c.Lref),wb=basis.map(v=>wrenchFrom(v,i,c.Lref));
  if(m.junction){for(let j=0;j<k;j++){g[j]+=jointDot(m.junction,wb[j],wp);if(H)for(let l=0;l<=j;l++)H[j][l]+=jointDot(m.junction,wb[j],wb[l]);}continue;}
  const cuts=[...new Set([0,path.L,...points.map(p=>p.stationMm)])].sort((a,b)=>a-b);
  for(let cut=1;cut<cuts.length;cut++)quadrature(cuts[cut]-cuts[cut-1],(x,w)=>{const s=x+cuts[cut-1];
   const t=path.tangent(s),prop=physicalSection(m,s/path.L),p=sectionWrench(path,q,a,wp,s,points,variation);
   const z=wb.map(v=>sectionWrench(path,[0,0,0],a,v,s));
   for(let j=0;j<k;j++){
    g[j]+=w*(complianceDot(z[j],p,t,prop)+strain*dot(z[j].slice(0,3),t));
    if(H)for(let l=0;l<=j;l++)H[j][l]+=w*complianceDot(z[j],z[l],t,prop);
   }
  });
 }
 c.supports.forEach((s,j)=>{
  const index=c.members.length*6+j,f=s.d<3?1:c.Lref,z=basis.map(v=>v[index]*f),p=part[index]*f;
  for(let a=0;a<k;a++){g[a]+=z[a]*((s.stiffness===undefined?0:p/s.stiffness)-s.value);if(H&&s.stiffness!==undefined)for(let b=0;b<=a;b++)H[a][b]+=z[a]*z[b]/s.stiffness;}
 });
 if(H)for(let a=0;a<k;a++)for(let b=0;b<a;b++)H[b][a]=H[a][b];
 return {H,g};
}

export function solveFlexibility(project,options={},caseSession){
 const methodId="PHYSICAL_FORCE_FLEXIBILITY_3D",warnings=[];
 const unavailable=(message,extra={})=>({methodId,status:"UNDEFINED",warnings:[...warnings,message],results:null,...extra});
 try{
  const tol=options.relativeTolerance??1e-10;
  if(!Number.isFinite(tol)||tol<=0||tol>=1)throw Error("Invalid relative tolerance");
  const c=compileProject(project,tol);
  const released=c.members.some(e=>Array.isArray(e.m.junction?.wrenchBasis));
  if(!released&&options.algorithm!=='DENSE_FORCE_METHOD'){const tree=solveRootedForest(c,tol);if(tree)return tree;return solveAnchoredRedundants(c,tol,caseSession,options.factorCacheSize!==0);}
  const useSparseRelease=released&&options.algorithm!=='DENSE_FORCE_METHOD';
  const sparse=useSparseRelease?sparseReleasedEquilibrium(c,tol):null;
  const dense=useSparseRelease?null:equilibrium(c),B=dense?.B,d=dense?.d;
  const reduced=useSparseRelease?null:released?reducedEquilibrium(c,B,d):{B,d,expand:x=>x,project:x=>x};
  const e=sparse??eliminate(reduced.B,d,tol);
  if(e.inconsistent)return unavailable("Applied loads cannot be equilibrated by physical supports",{equilibriumRank:e.rank});
  if(e.rank<(sparse?.rowCount??B.length))return unavailable("Mechanism or unconstrained rigid-body motion; no unique displacement",{equilibriumRank:e.rank});
  const basis=sparse?sparse.basis():e.basis.map(reduced.expand),part=sparse?sparse.particular():reduced.expand(e.particular),{H,g}=complementary(c,part,basis),r=solvePositive(H,scale(g,-1),tol);
  if(r===null)return unavailable("Redundant system has non-unique forces or zero flexibility",{equilibriumRank:e.rank});
  let x=part.slice();r.forEach((v,i)=>{x=add(x,scale(basis[i],v));});
  const fullGrad=zeros(x.length);for(const el of c.members){const inc=memberIncrement(el,wrenchFrom(x,el.i,c.Lref));fullGrad.splice(6*el.i,6,...inc.forceGradient,...scale(inc.rotation,c.Lref));}
  c.supports.forEach((s,j)=>{const i=c.members.length*6+j,f=s.d<3?1:c.Lref;fullGrad[i]=f*((s.stiffness===undefined?0:x[i]*f/s.stiffness)-s.value);});
  const u=sparse?sparse.displacement(fullGrad):zeros(B.length);
  if(!sparse){const projectedGrad=reduced.project(fullGrad),grad=e.piv.map(j=>projectedGrad[j]);for(let j=0;j<u.length;j++)for(let i=0;i<e.piv.length;i++)u[j]-=e.T[i][j]*grad[i];}
  const nodeResults=Object.create(null),memberResults=Object.create(null);
  c.nodes.forEach((n,i)=>{nodeResults[n.id]={pointMm:n.xyz,displacement:u.slice(6*i,6*i+3),rotation:scale(u.slice(6*i+3,6*i+6),1/c.Lref),reaction:zeros(6)};});
  c.supports.forEach((s,j)=>{nodeResults[s.id].reaction[s.d]=x[c.members.length*6+j]*(s.d<3?1:c.Lref);});
  for(const el of c.members){
   const {m,i}=el,w=wrenchFrom(x,i,c.Lref);
   if(!m.junction)memberResults[m.id]=memberRecord(el,w,nodeResults[c.nodes[el.ai].id],tol);
   if(m.arc&&!Number.isFinite(m.bendFlexibility))warnings.push(m.id+": geometric bend only; no sourced flexibility factor");
  }
  const residual=sparse?sparse.residual(x):B.map((row,i)=>dot(row,x)-d[i]);
  const maxResidual=residual.reduce((v,a)=>Math.max(v,Math.abs(a)),0),loadScale=[...(d??[]),...x].reduce((v,a)=>Math.max(v,Math.abs(a)),1);
  if(maxResidual>tol*loadScale*100)warnings.push("Equilibrium residual exceeds numerical target");
  const compatibility=complementary(c,x,basis,true).g;
  return {methodId,status:"CALCULATED",warnings,results:{nodeResults,memberResults,diagnostics:{algorithm:sparse?'SPARSE_REDUCED_WRENCH_FORCE_METHOD':released?'DENSE_REDUCED_WRENCH_FORCE_METHOD':'DENSE_FORCE_METHOD',...sparse?.diagnostics,releasedDirections:c.members.reduce((s,e)=>s+(e.m.junction?6-(e.m.junction.rank??6):0),0),rank:e.rank,redundants:r.length,physicalMembers:c.members.length,equilibriumResidualScaledN:maxResidual,relativeEquilibriumResidual:maxResidual/loadScale,compatibilityResidualScaledMm:Math.max(0,...compatibility.map(Math.abs)),relativeTolerance:tol,quadrature:"GAUSS_16",lengthScaleMm:c.Lref}}};
 }catch(error){return unavailable(error.message);}
}
