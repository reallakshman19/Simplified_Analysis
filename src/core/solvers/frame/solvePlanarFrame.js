import { thermalProperties } from '../../engineering-data/screeningProperties.js';

import {PSI_TO_MPA,zeros,matrix,dot,mv,add,finite,normMaterial,solve,sectionFor,resolveNodalLoads} from './frameCommon.js';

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
 const warnings=['Linear elastic XY centerline model; no out-of-plane loads, pressure, friction/contact, fitting SIF or local valve/flange stress. Reducer uses harmonic mean section stiffness; component factors are user assumptions.'];
 try{
  if(geometry?.unit!=='mm')throw Error('Frame expects canonical mm geometry.');
  const nodes=geometry.nodes||[],segments=geometry.segments||[];
  if(!nodes.length||!segments.length)throw Error('No frame elements.');
  if(nodes.some(n=>![n.x,n.y,n.z].every(finite)||Math.abs(n.z-nodes[0].z)>1e-6))throw Error('Non-XY geometry requires spatial frame analysis.');
  const index=new Map(nodes.map((n,i)=>[n.id,i]));
  if(index.size!==nodes.length||new Set(segments.map(s=>s.id)).size!==segments.length)throw Error('Duplicate frame IDs.');
  const nd=3*nodes.length,K=matrix(nd),F=zeros(nd),elements=[],fixed=new Map(),spring=zeros(nd),load=zeros(nd);
  for(const s of segments){
   const ia=index.get(s.startNodeId),ib=index.get(s.endNodeId);
   if(ia===undefined||ib===undefined)throw Error('Missing element endpoint: '+s.id);
   const a=nodes[ia],b=nodes[ib],dx=b.x-a.x,dy=b.y-a.y,L=Math.hypot(dx,dy);
   if(!(L>0))throw Error('Zero-length frame element: '+s.id);
   const sec=sectionFor(s,settings),p=s.meta||{};
   const thermal=thermalProperties({material:normMaterial(p.material??s.material??settings.material??geometry.material),tInstall:p.tInstall??settings.tInstall??geometry.tInstall??70,tOperate:p.tOperate??settings.tOperate??geometry.tOperate, outside:settings.outside??'clamp',...(settings.expansion?{expansion:settings.expansion}:{}),...(settings.modulus?{modulus:settings.modulus}:{})});
   const E=p.modulusMPa??settings.modulusMPa??(thermal.modulusPsi===null?null:thermal.modulusPsi*PSI_TO_MPA);
   const strain=p.thermalStrain??settings.thermalStrain??thermal.strain;
   if(!(E>0)||!finite(strain))throw Error('Material or thermal input missing: '+s.id);
   warnings.push(...thermal.warnings.map(w=>s.id+': '+w));
   const EA=E*sec.A*sec.factor,EI=E*sec.I*sec.factor;
   const kl=localMatrix(L,EA,EI),T=transformation(dx/L,dy/L),TT=transpose(T),kg=mm(mm(TT,kl),T);
   const pl=[-EA*strain,0,0,EA*strain,0,0],pg=mv(TT,pl),ix=[3*ia,3*ia+1,3*ia+2,3*ib,3*ib+1,3*ib+2];
   for(let i=0;i<6;i++){F[ix[i]]+=pg[i];for(let j=0;j<6;j++)K[ix[i]][ix[j]]+=kg[i][j];}
   elements.push({id:s.id,type:s.type,ix,T,kl,pl,L,sec,E,strain});
   // Optional component lumped mass inertial load in the XY plane. Pipe distributed weight not implied.
   const g=settings.accelerationMmS2??[0,0],mass=p.massKg??0;
   if(!Array.isArray(g)||g.length!==2||!g.every(finite)||!finite(mass)||mass<0)throw Error('Invalid component mass or acceleration.');
   for(const j of [ia,ib])for(let k=0;k<2;k++)load[3*j+k]+=mass*g[k]/2000;
  }
  nodes.forEach((n,i)=>{
   const r=constraints(n),p=settings.nodeOverrides?.[n.id]||{},m=n.meta||{};
   const loads=resolveNodalLoads(m.loads,p.loads),springs={...m.springs,...p.springs},movement={...m.movement,...p.movement};
   ['x','y','rz'].forEach((key,j)=>{
    const dof=3*i+j,lf=loads[key]??0,ks=springs[key]??0;
    if(!finite(lf)||!finite(ks)||ks<0)throw Error('Invalid load/spring: '+n.id);
    load[dof]+=lf;spring[dof]=ks;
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
   return [e.id,{type:e.type,lengthMm:e.L,areaMm2:e.sec.A,inertiaMm4:e.sec.I,sectionModulusMm3:e.sec.Z,stiffnessFactor:e.sec.factor,E_MPa:e.E,strain:e.strain,n1:q[0],v1:q[1],m1:q[2],n2:q[3],v2:q[4],m2:q[5],nominalSectionStressMPa:stress}];
  }));
  return {methodId:'PLANAR_LINEAR_ELASTIC_FRAME',status:'CALCULATED',units:{length:'mm',force:'N',moment:'N-mm',stress:'MPa'},nodeResults,elementResults,freeResidualMax:residual,warnings:[...new Set(warnings)],settings:structuredClone(settings)};
 }catch(err){return {methodId:'PLANAR_LINEAR_ELASTIC_FRAME',status:'UNDEFINED',nodeResults:{},elementResults:{},warnings:[...warnings,err.message],settings:structuredClone(settings)};}
}
