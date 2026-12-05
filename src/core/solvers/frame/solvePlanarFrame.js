import {recoverMemberSections} from './memberRecovery.js';
import {resolvePressureThrusts} from './pressureThrust.js';
import {zeros,matrix,dot,mv,add,finite,solve,resolveMechanicalProperties,resolveNodalLoads} from './frameCommon.js';

function localMatrix(L,EA,EI){
 const a=EA/L,b=12*EI/L**3,c=6*EI/L**2,d=4*EI/L,e=2*EI/L;
 return [[a,0,0,-a,0,0],[0,b,c,0,-b,c],[0,c,d,0,-c,e],[-a,0,0,a,0,0],[0,-b,-c,0,b,-c],[0,c,e,0,-c,d]];
}
function transformation(c,s){return [[c,s,0,0,0,0],[-s,c,0,0,0,0],[0,0,1,0,0,0],[0,0,0,c,s,0],[0,0,0,-s,c,0],[0,0,0,0,0,1]];}
function transpose(a){return a[0].map((_,i)=>a.map(r=>r[i]));}
function mm(a,b){const bt=transpose(b);return a.map(r=>bt.map(c=>dot(r,c)));}
function constraints(n){
 const explicit=n.meta?.sketcherSupport?.restraint;
 if(explicit&&typeof explicit==='object')return explicit;
 return n.restraint==='ANCHOR'?{x:true,y:true,rz:true}:{};
}

/** Small-displacement Euler–Bernoulli planar frame in N/mm/MPa.
 * Explicit supports, nodal forces, prescribed movement, spring stiffness and thermal initial strain.
 * No out-of-plane, pressure, friction-contact, bend SIF or code-compliance claims.
 */
export function solvePlanarFrame(geometry,settings={}){
 const warnings=['Linear elastic XY centerline model; no out-of-plane loads, pressure membrane stress, friction/contact, detailed fitting SIF or local valve/flange stress. Reducer uses harmonic mean section stiffness; component factors are user assumptions.'];
 try{
  if(geometry?.unit!=='mm')throw Error('Frame expects canonical mm geometry.');
  const nodes=geometry.nodes||[],segments=geometry.segments||[];
  if(!nodes.length||!segments.length)throw Error('No frame elements.');
  if(nodes.some(n=>![n.x,n.y,n.z].every(finite)||Math.abs(n.z-nodes[0].z)>1e-6))throw Error('Non-XY geometry requires spatial frame analysis.');
  const index=new Map(nodes.map((n,i)=>[n.id,i]));
  if(index.size!==nodes.length||new Set(segments.map(s=>s.id)).size!==segments.length)throw Error('Duplicate frame IDs.');
  const nd=3*nodes.length,K=matrix(nd),F=zeros(nd),elements=[],fixed=new Map(),spring=zeros(nd),load=zeros(nd);
  const g=settings.accelerationMmS2??[0,0];if(!Array.isArray(g)||g.length!==2||!g.every(finite))throw Error('Planar acceleration must contain two finite components.');let massKg=0;const thrust=resolvePressureThrusts(settings,index,2);warnings.push(...thrust.warnings);
  for(const s of segments){
   const ia=index.get(s.startNodeId),ib=index.get(s.endNodeId);
   if(ia===undefined||ib===undefined)throw Error('Missing element endpoint: '+s.id);
   const a=nodes[ia],b=nodes[ib],dx=b.x-a.x,dy=b.y-a.y,L=Math.hypot(dx,dy);
   if(!(L>0))throw Error('Zero-length frame element: '+s.id);
   const {sec,E,G,strain,flex,EA,EI,mass,warnings:propertyWarnings}=resolveMechanicalProperties(s,L,geometry,settings);warnings.push(...propertyWarnings);massKg+=mass.totalKg;
   const kl=localMatrix(L,EA,EI),T=transformation(dx/L,dy/L),TT=transpose(T),kg=mm(mm(TT,kl),T);
   const [qx,qy]=mv(T,[g[0]*mass.totalKg/(1000*L),g[1]*mass.totalKg/(1000*L),0,0,0,0]);
   const distributed=[qx*L/2,qy*L/2,qy*L**2/12,qx*L/2,qy*L/2,-qy*L**2/12];
   const thermal=[-EA*strain,0,0,EA*strain,0,0],pl=add(thermal,distributed),pg=mv(TT,pl),pm=mv(TT,distributed),ix=[3*ia,3*ia+1,3*ia+2,3*ib,3*ib+1,3*ib+2];
   for(let j=0;j<6;j++){F[ix[j]]+=pg[j]-pm[j];load[ix[j]]+=pm[j];for(let k=0;k<6;k++)K[ix[j]][ix[k]]+=kg[j][k];}
   elements.push({id:s.id,type:s.type,ix,T,kl,pl,L,sec,E,G,strain,flex,mass,distributed:[qx,qy,0],bendingStressFactor:s.meta?.bendingStressFactor??settings.bendingStressFactors?.[s.type]??1});
  }
  nodes.forEach((n,i)=>{
   const r=constraints(n),p=settings.nodeOverrides?.[n.id]||{},m=n.meta||{};
   const loads=resolveNodalLoads(m.loads,p.loads),springs={...m.springs,...p.springs},movement={...m.movement,...p.movement};
    const mass=p.massKg??m.massKg??0;if(!finite(mass)||mass<0)throw Error('Invalid node mass '+n.id);massKg+=mass;
   ['x','y','rz'].forEach((key,j)=>{
    const dof=3*i+j,lf=loads[key]??0,ks=springs[key]??0;
    if(!finite(lf)||!finite(ks)||ks<0)throw Error('Invalid load/spring: '+n.id);
    load[dof]+=lf+(j<2?mass*g[j]/1000+(thrust.loads.get(n.id)?.[j]??0):0);spring[dof]=ks;
    const restraint=p.restraint?.[key]??r[key];
    if(restraint===true||movement[key]!==undefined){
      const val=movement[key]??0;if(!finite(val))throw Error('Invalid prescribed movement: '+n.id);fixed.set(dof,val);
    }
   });
   if(n.restraint==='SUPPORT'&&r.z)warnings.push(n.id+': vertical rest support is outside XY frame DOFs.');
   if(n.restraint==='GUIDE'&&!r.x&&!r.y&&!r.rz)warnings.push(n.id+': no explicit in-plane guide direction.');
  });
  const physicalK=K.map(r=>r.slice()),rhs=add(F,load);
  for(let i=0;i<nd;i++)K[i][i]+=spring[i];
  const free=Array.from({length:nd},(_,i)=>i).filter(i=>!fixed.has(i)),u=zeros(nd);
  for(const [i,v] of fixed)u[i]=v;
  const reduced=free.map(i=>free.map(j=>K[i][j])),fr=free.map(i=>rhs[i]-[...fixed].reduce((sum,[j,v])=>sum+K[i][j]*v,0));
  solve(reduced,fr).forEach((v,i)=>u[free[i]]=v);
  const r=mv(physicalK,u).map((v,i)=>v-rhs[i]),residual=free.reduce((max,i)=>Math.max(max,Math.abs(r[i]+spring[i]*u[i])),0);
  const supportReaction=r.map((v,i)=>fixed.has(i)?v:-spring[i]*u[i]);
  const nodeResults=Object.fromEntries(nodes.map((n,i)=>[n.id,{uxMm:u[3*i],uyMm:u[3*i+1],rzRad:u[3*i+2],fxN:supportReaction[3*i],fyN:supportReaction[3*i+1],mzNmm:supportReaction[3*i+2],fixed:['x','y','rz'].filter((_,j)=>fixed.has(3*i+j))}]));
  const elementResults=Object.fromEntries(elements.map(e=>{
   const local=mv(e.T,e.ix.map(i=>u[i])),q=mv(e.kl,local).map((v,i)=>v-e.pl[i]);
   const stress=Math.max(Math.abs(q[0])/e.sec.A+Math.abs(q[2])/e.sec.Z,Math.abs(q[3])/e.sec.A+Math.abs(q[5])/e.sec.Z);
   const sectionRecovery=recoverMemberSections({lengthMm:e.L,endForces:[q[0],q[1],0,0,0,q[2],q[3],q[4],0,0,0,q[5]],distributedLoad:e.distributed,section:e.sec,bendingStressFactor:e.bendingStressFactor});
   return [e.id,{sectionRecovery,nominalMaxEquivalentStressMPa:sectionRecovery.governing.nominalEquivalentStressMPa,governingPositionMm:sectionRecovery.governing.positionMm,type:e.type,lengthMm:e.L,areaMm2:e.sec.A,inertiaMm4:e.sec.I,sectionModulusMm3:e.sec.Z,stiffnessFactor:e.sec.factor,bendingFlexibility:e.flex,mass:e.mass,E_MPa:e.E,G_MPa:e.G,strain:e.strain,n1:q[0],v1:q[1],m1:q[2],n2:q[3],v2:q[4],m2:q[5],nominalSectionStressMPa:stress}];
  }));
  return {methodId:'PLANAR_LINEAR_ELASTIC_FRAME',status:thrust.warnings.length?'PARTIAL':'CALCULATED',pressureThrusts:thrust.records,units:{length:'mm',force:'N',moment:'N-mm',stress:'MPa'},nodeResults,elementResults,totalMassKg:massKg,freeResidualMax:residual,warnings:[...new Set(warnings)],settings:structuredClone(settings)};
 }catch(err){return {methodId:'PLANAR_LINEAR_ELASTIC_FRAME',status:'UNDEFINED',nodeResults:{},elementResults:{},warnings:[...warnings,err.message],settings:structuredClone(settings)};}
}
