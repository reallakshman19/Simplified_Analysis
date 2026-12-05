import {sparseMatrix,addSparse,sparseMultiply,solveSparseSystem} from './sparseStiffness.js';
import {thermalProperties,circularSection} from '../../engineering-data/screeningProperties.js';
import {PSI_TO_MPA,zeros,matrix,dot,mv,add,finite,normMaterial,solve,sectionFor,resolveNodalLoads} from './frameCommon.js';

const keys=['x','y','z','rx','ry','rz'];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=v=>{const n=Math.hypot(...v);if(!(n>0))throw Error('Invalid direction');return v.map(x=>x/n);};
const transpose=a=>a[0].map((_,i)=>a.map(r=>r[i]));
const mm=(a,b)=>{const bt=transpose(b);return a.map(r=>bt.map(c=>dot(r,c)));};
function axes(delta){
 const x=unit(delta),ref=Math.abs(x[2])<.95?[0,0,1]:[0,1,0],y=unit(cross(ref,x)),z=cross(x,y);
 const R=[x,y,z],T=matrix(12);
 for(let k=0;k<4;k++)for(let i=0;i<3;i++)for(let j=0;j<3;j++)T[3*k+i][3*k+j]=R[i][j];
 return {R,T};
}
function localStiffness(L,EA,EI,GJ){
 const k=matrix(12);
 for(const [i,j,v] of [[0,6,EA/L],[3,9,GJ/L]]){k[i][i]+=v;k[j][j]+=v;k[i][j]-=v;k[j][i]-=v;}
 const b=12*EI/L**3,c=6*EI/L**2,d=4*EI/L,e=2*EI/L;
 const kb=[[b,c,-b,c],[c,d,-c,e],[-b,-c,b,-c],[c,e,-c,d]];
 for(const [idx,sign] of [[[1,5,7,11],[1,1,1,1]],[[2,4,8,10],[1,-1,1,-1]]])
  for(let i=0;i<4;i++)for(let j=0;j<4;j++)k[idx[i]][idx[j]]+=kb[i][j]*sign[i]*sign[j];
 return k;
}
function massFor(s,L,settings){
 const p=s.meta||{},pipe=p.pipe||{},od=pipe.od_mm??p.od_mm,wall=pipe.wall_mm??p.wall_mm??s.thickness;
 const raw=circularSection({od,wall});if(!raw)throw Error('Missing nominal section: '+s.id);
 let area=raw.area,bore=Math.PI/4*raw.id**2;
 if(s.type==='REDUCER'){
   const end=circularSection({od:p.outletOdMm,wall:p.outletWallMm});if(!end)throw Error('Missing reducer outlet: '+s.id);
   area=(area+end.area)/2;bore=(bore+Math.PI/4*end.id**2)/2;
 }
 const density=p.densityKgM3??settings.densityKgM3??7850,fluid=p.fluidDensityKgM3??settings.fluidDensityKgM3??0;
 const ins=p.insulationMm??settings.insulationMm??0,insDensity=p.insulationDensityKgM3??settings.insulationDensityKgM3??0;
 const explicit=p.massKg;
 if(![density,fluid,ins,insDensity].every(v=>finite(v)&&v>=0)||(explicit!==undefined&&(!finite(explicit)||explicit<0)))throw Error('Invalid mass input '+s.id);
 const metal=explicit??area*L*density/1e9;
 const fluidKg=bore*L*fluid/1e9;
 const insulationKg=(p.insulated===false?0:Math.PI/4*((od+2*ins)**2-od**2)*L*insDensity/1e9);
 return {metalKg:metal,fluidKg,insulationKg,totalKg:metal+fluidKg+insulationKg};
}
function restraintOf(n){return n.meta?.sketcherSupport?.restraint??(n.restraint==='ANCHOR'?Object.fromEntries(keys.map(k=>[k,true])):{});}
function localLoads(L,q,EA,strain){
 const [x,y,z]=q,pl=zeros(12);
 pl[0]=-EA*strain+x*L/2;pl[6]=EA*strain+x*L/2;
 pl[1]=pl[7]=y*L/2;pl[2]=pl[8]=z*L/2;
 pl[5]=y*L**2/12;pl[11]=-pl[5];pl[4]=-z*L**2/12;pl[10]=-pl[4];
 return pl;
}
export function solveSpatialFrame(geometry,settings={}){
 const warnings=['Linear elastic 3D Euler–Bernoulli centerline frame; bilateral supports, no contact/friction, pressure or code stress checks. Component stiffness factors are explicit modeling assumptions; no local fitting SIF. Distributed mass loads use consistent beam load vectors.'];
 try{
  if(geometry?.unit!=='mm')throw Error('Canonical coordinates must be mm.');
  const nodes=geometry.nodes||[],segments=geometry.segments||[];
  if(!nodes.length||!segments.length)throw Error('No frame model.');
  if(nodes.some(n=>![n.x,n.y,n.z].every(finite)))throw Error('Invalid node coordinates.');
  const index=new Map(nodes.map((n,i)=>[n.id,i]));if(index.size!==nodes.length||new Set(segments.map(s=>s.id)).size!==segments.length)throw Error('Duplicate IDs.');
  const g=settings.accelerationMmS2??[0,0,-9806.65];if(!Array.isArray(g)||g.length!==3||!g.every(finite))throw Error('Invalid acceleration.');
  const nd=6*nodes.length,useSparse=settings.linearSolver==='sparse'||(settings.linearSolver!=='dense'&&nd>=(settings.sparseThresholdDof??240)),K=useSparse?sparseMatrix(nd):matrix(nd),rhs=zeros(nd),mechanical=zeros(nd),fixed=new Map(),spring=zeros(nd),els=[];
  let massKg=0;
  for(const s of segments){
   const ia=index.get(s.startNodeId),ib=index.get(s.endNodeId);if(ia===undefined||ib===undefined)throw Error('Missing endpoint '+s.id);
   const a=nodes[ia],b=nodes[ib],delta=[b.x-a.x,b.y-a.y,b.z-a.z],L=Math.hypot(...delta);if(!(L>0))throw Error('Zero length '+s.id);
   const p=s.meta||{},sec=sectionFor(s,settings);
   const thermal=thermalProperties({material:normMaterial(p.material??s.material??settings.material??geometry.material),tInstall:p.tInstall??settings.tInstall??geometry.tInstall??70,tOperate:p.tOperate??settings.tOperate??geometry.tOperate,outside:settings.outside??'clamp',...(settings.expansion?{expansion:settings.expansion}:{}),...(settings.modulus?{modulus:settings.modulus}:{})});
   const E=p.modulusMPa??settings.modulusMPa??(thermal.modulusPsi===null?null:thermal.modulusPsi*PSI_TO_MPA),strain=p.thermalStrain??settings.thermalStrain??thermal.strain;
   const nu=p.poisson??settings.poisson??.3,G=p.shearModulusMPa??settings.shearModulusMPa??E/(2*(1+nu));
   const flex=p.bendingFlexibility??settings.bendingFlexibility?.[s.type]??1;
   if(!(E>0&&G>0&&flex>0&&nu> -1&&nu<.5)||![E,G,strain,flex,nu].every(finite))throw Error('Invalid material/flexibility '+s.id);
   warnings.push(...thermal.warnings.map(w=>s.id+': '+w));
   const EA=E*sec.A*sec.factor,EI=E*sec.I*sec.factor/flex,GJ=G*2*sec.I*sec.factor;
   const {R,T}=axes(delta),TT=transpose(T),kl=localStiffness(L,EA,EI,GJ),kg=mm(mm(TT,kl),T);
   const mass=massFor(s,L,settings);massKg+=mass.totalKg;
   const q=mv(R,g.map(v=>v*mass.totalKg/(1000*L)));
   const pl=localLoads(L,q,EA,strain),pg=mv(TT,pl),pm=mv(TT,localLoads(L,q,0,0));
   const ix=[...Array.from({length:6},(_,i)=>6*ia+i),...Array.from({length:6},(_,i)=>6*ib+i)];
   for(let i=0;i<12;i++){rhs[ix[i]]+=pg[i];mechanical[ix[i]]+=pm[i];for(let j=0;j<12;j++){if(useSparse)addSparse(K,ix[i],ix[j],kg[i][j]);else K[ix[i]][ix[j]]+=kg[i][j];}}
   els.push({s,ix,T,kl,pl,L,sec,mass,E,G,strain,flex});
  }
  nodes.forEach((n,i)=>{
   const meta=n.meta||{},o=settings.nodeOverrides?.[n.id]||{},r=restraintOf(n),loads=resolveNodalLoads(meta.loads,o.loads),springs={...meta.springs,...o.springs},movement={...meta.movement,...o.movement};
   const mass=o.massKg??meta.massKg??0;if(!finite(mass)||mass<0)throw Error('Invalid node mass '+n.id);massKg+=mass;
   keys.forEach((key,j)=>{
    const d=6*i+j,lf=loads[key]??0,ks=springs[key]??0;if(!finite(lf)||!finite(ks)||ks<0)throw Error('Invalid support/load '+n.id);
    const f=lf+(j<3?mass*g[j]/1000:0);rhs[d]+=f;mechanical[d]+=f;spring[d]=ks;
    if((o.restraint?.[key]??r[key])===true||movement[key]!==undefined){const v=movement[key]??0;if(!finite(v))throw Error('Invalid movement '+n.id);fixed.set(d,v);}
   });
   if(['GUIDE','SUPPORT'].includes(n.restraint)&&!keys.some(k=>(o.restraint?.[k]??r[k])===true||(springs[k]??0)>0))warnings.push(n.id+': no explicit support direction; left free.');
  });
  const free=Array.from({length:nd},(_,i)=>i).filter(i=>!fixed.has(i));let u,statistics,physicalProduct;
  if(useSparse){const solved=solveSparseSystem(K,rhs,free,fixed,spring,{pivotTolerance:settings.pivotTolerance??1e-13});u=solved.u;statistics=solved.statistics;physicalProduct=sparseMultiply(K,u);}
  else {const physical=K.map(r=>r.slice());for(let i=0;i<nd;i++)K[i][i]+=spring[i];u=zeros(nd);for(const [i,v] of fixed)u[i]=v;
   const reduced=free.map(i=>free.map(j=>K[i][j])),fr=free.map(i=>rhs[i]-[...fixed].reduce((s,[j,v])=>s+K[i][j]*v,0));
   solve(reduced,fr).forEach((v,i)=>u[free[i]]=v);physicalProduct=mv(physical,u);statistics={algorithm:'dense-pivoted',denseEquivalentEntries:nd**2};}
  const reaction=physicalProduct.map((v,i)=>v-rhs[i]),residual=free.reduce((m,i)=>Math.max(m,Math.abs(reaction[i]+spring[i]*u[i])),0);
  const supportReaction=reaction.map((v,i)=>fixed.has(i)?v:-spring[i]*u[i]);
  const freeForceResidualN=free.filter(i=>i%6<3).reduce((m,i)=>Math.max(m,Math.abs(reaction[i]+spring[i]*u[i])),0);
  const freeMomentResidualNmm=free.filter(i=>i%6>=3).reduce((m,i)=>Math.max(m,Math.abs(reaction[i]+spring[i]*u[i])),0);
  const nodeResults=Object.fromEntries(nodes.map((n,i)=>[n.id,{displacement:u.slice(6*i,6*i+6),reaction:supportReaction.slice(6*i,6*i+6),fixed:keys.filter((_,j)=>fixed.has(6*i+j)),springs:spring.slice(6*i,6*i+6)}]));
  const elementResults=Object.fromEntries(els.map(e=>{
    const q=mv(e.kl,mv(e.T,e.ix.map(i=>u[i]))).map((v,i)=>v-e.pl[i]);
    const vm=off=>{const normal=Math.abs(q[off])/e.sec.A+Math.hypot(q[off+4],q[off+5])/e.sec.Z, shear=Math.abs(q[off+3])/(2*e.sec.Z);return Math.hypot(normal,Math.sqrt(3)*shear);};
    return [e.s.id,{type:e.s.type,lengthMm:e.L,localEndForces:q,nominalEndEquivalentStressMPa:Math.max(vm(0),vm(6)),areaMm2:e.sec.A,inertiaMm4:e.sec.I,stiffnessFactor:e.sec.factor,bendingFlexibility:e.flex,mass:e.mass,E_MPa:e.E,G_MPa:e.G,strain:e.strain}];
  }));
  const balance=[0,0,0,0,0,0];nodes.forEach((n,i)=>{const f=mechanical.slice(6*i,6*i+3).map((v,j)=>v+supportReaction[6*i+j]);const moment=cross([n.x,n.y,n.z],f);for(let j=0;j<3;j++){balance[j]+=f[j];balance[j+3]+=moment[j]+mechanical[6*i+j+3]+supportReaction[6*i+j+3];}});
  return {methodId:'SPATIAL_LINEAR_ELASTIC_FRAME',status:'CALCULATED',units:{length:'mm',force:'N',moment:'N-mm',stress:'MPa'},nodeResults,elementResults,totalMassKg:massKg,freeResidualMax:residual,freeForceResidualN,freeMomentResidualNmm,globalEquilibrium:balance,freeDof:free.length,totalDof:nd,solverStatistics:statistics,warnings:[...new Set(warnings)],settings:structuredClone(settings)};
 }catch(e){return {methodId:'SPATIAL_LINEAR_ELASTIC_FRAME',status:'UNDEFINED',nodeResults:{},elementResults:{},warnings:[...warnings,e.message],settings:structuredClone(settings)};}
}
