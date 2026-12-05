import { circularSection, thermalProperties } from '../../engineering-data/screeningProperties.js';

const PSI_TO_MPA=0.006894757293168;
const zeros=n=>Array(n).fill(0);
const matrix=n=>Array.from({length:n},()=>zeros(n));
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const mv=(a,x)=>a.map(row=>dot(row,x));
const add=(a,b)=>a.map((v,i)=>v+b[i]);
const finite=(v)=>typeof v==='number'&&Number.isFinite(v);
const normMaterial=name=>/stainless|austenitic/i.test(name)?'Austenitic Stainless Steel 18 Cr 8 Ni':/carbon|a106/i.test(name)?'Carbon Steel':name;

// Scaled symmetric-system elimination with pivoting. Singular mechanisms are reported,
// never hidden by artificial supports or stiffness.
function solve(K,f){
 const n=f.length;if(!n)return [];
 const d=K.map((r,i)=>Math.sqrt(r[i]));
 if(d.some(v=>!(v>0)))throw Error('Unrestrained or zero-stiffness DOF.');
 const a=K.map((r,i)=>[...r.map((v,j)=>v/d[i]/d[j]),f[i]/d[i]]);
 for(let i=0;i<n;i++){
  let p=i;for(let j=i+1;j<n;j++)if(Math.abs(a[j][i])>Math.abs(a[p][i]))p=j;
  if(Math.abs(a[p][i])<1e-13)throw Error('Singular or ill-conditioned frame: check physical supports.');
  [a[p],a[i]]=[a[i],a[p]];
  for(let j=i+1;j<n;j++){const q=a[j][i]/a[i][i];for(let k=i;k<=n;k++)a[j][k]-=q*a[i][k];}
 }
 const x=zeros(n);for(let i=n-1;i>=0;i--){let v=a[i][n];for(let j=i+1;j<n;j++)v-=a[i][j]*x[j];x[i]=v/a[i][i];}
 return x.map((v,i)=>v/d[i]);
}
function sectionFor(s,settings){
 const p=s.meta||{}, pipe=p.pipe||{};
 const od=pipe.od_mm??p.od_mm,wall=pipe.wall_mm??p.wall_mm??s.thickness;
 const a=circularSection({od,wall,corrosion:p.corrosionMm??settings.corrosionMm??0,millTolerance:p.millTolerance??settings.millTolerance??0});
 if(!a)throw Error('Invalid or missing section: '+s.id);
 let A=a.area,I=a.inertia,Z=a.sectionModulus;
 if(s.type==='REDUCER'){
   const b=circularSection({od:p.outletOdMm,wall:p.outletWallMm,corrosion:p.corrosionMm??settings.corrosionMm??0,millTolerance:p.millTolerance??settings.millTolerance??0});
   if(!b)throw Error('Reducer outlet section missing: '+s.id);
   A=2/(1/A+1/b.area);I=2/(1/I+1/b.inertia);Z=Math.min(Z,b.sectionModulus);
 }
 const factor=settings.componentFactors?.[s.type]??p.stiffnessFactor??1;
 if(!finite(factor)||factor<=0)throw Error('Invalid component stiffness factor: '+s.id);
 return {A,I,Z,factor};
}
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
   const thermal=thermalProperties({material:normMaterial(p.material??s.material??settings.material??geometry.material),tInstall:p.tInstall??settings.tInstall??geometry.tInstall??70,tOperate:p.tOperate??settings.tOperate??geometry.tOperate, outside:settings.outside??'clamp'});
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
   const loads=p.loads??m.loads??{},springs=p.springs??m.springs??{},movement=p.movement??m.movement??{};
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
  const nodeResults=Object.fromEntries(nodes.map((n,i)=>[n.id,{uxMm:u[3*i],uyMm:u[3*i+1],rzRad:u[3*i+2],fxN:r[3*i],fyN:r[3*i+1],mzNmm:r[3*i+2],fixed:['x','y','rz'].filter((_,j)=>fixed.has(3*i+j))}]));
  const elementResults=Object.fromEntries(elements.map(e=>{
   const local=mv(e.T,e.ix.map(i=>u[i])),q=mv(e.kl,local).map((v,i)=>v-e.pl[i]);
   const stress=Math.max(Math.abs(q[0])/e.sec.A+Math.abs(q[2])/e.sec.Z,Math.abs(q[3])/e.sec.A+Math.abs(q[5])/e.sec.Z);
   return [e.id,{type:e.type,lengthMm:e.L,areaMm2:e.sec.A,inertiaMm4:e.sec.I,sectionModulusMm3:e.sec.Z,stiffnessFactor:e.sec.factor,E_MPa:e.E,strain:e.strain,n1:q[0],v1:q[1],m1:q[2],n2:q[3],v2:q[4],m2:q[5],nominalSectionStressMPa:stress}];
  }));
  return {methodId:'PLANAR_LINEAR_ELASTIC_FRAME',status:'CALCULATED',units:{length:'mm',force:'N',moment:'N-mm',stress:'MPa'},nodeResults,elementResults,freeResidualMax:residual,warnings:[...new Set(warnings)],settings:structuredClone(settings)};
 }catch(err){return {methodId:'PLANAR_LINEAR_ELASTIC_FRAME',status:'UNDEFINED',nodeResults:{},elementResults:{},warnings:[...warnings,err.message],settings:structuredClone(settings)};}
}
