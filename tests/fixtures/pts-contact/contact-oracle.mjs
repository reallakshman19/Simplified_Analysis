// Independent closed-form 3D cantilever fixture oracle. No solver import needed.
// Global support-on-pipe sign; N, mm, Nmm, MPa. Geometry along +X.
import {writeFileSync} from 'node:fs';
export const D=114.3,t=6.02,L=2000,E=200000,nu=.3,di=D-2*t;
export const A=Math.PI*(D*D-di*di)/4,I=Math.PI*(D**4-di**4)/64;
export const kx=E*A/L,kb=3*E*I/L**3;
const axes=['x','y','z'];
const axisVec=(v,key)=>axes.map(x=>x===key?v:0);
const dot=(x,y)=>x.reduce((s,v,i)=>s+v*y[i],0);
const cross=(x,y)=>[x[1]*y[2]-x[2]*y[1],x[2]*y[0]-x[0]*y[2],x[0]*y[1]-x[1]*y[0]];
const mul=(x,a)=>x.map(v=>v*a);
const vec=x=>Object.fromEntries(axes.map((k,i)=>[k,x[i]]));
const id=(row,side)=>'B:'+row+':'+side;
const face=(row,side,axis,gapMm,mu=0,kt=null)=>({id:id(row,side),nodeId:'B',axis,sign:side==='NEG'?1:-1,gapMm,frictionCoefficient:mu,...(kt==null?{}:{tangentialStiffnessNPerMm:kt})});
const geometry={unit:'mm',nodes:[{id:'A',x:0,y:0,z:0,restraint:'ANCHOR'},{id:'B',x:L,y:0,z:0,restraint:'FREE'}],segments:[{id:'P',type:'PIPE',startNodeId:'A',endNodeId:'B',diameter:D,thickness:t,material:'Carbon Steel',meta:{modulusMPa:E,shearModulusMPa:E/(2*(1+nu)),poisson:nu,explicitModulusOverride:true,thermalStrain:0,explicitStrainOverride:true,densityKgM3:7850,fluidDensityKgM3:0,insulationMm:0,insulationDensityKgM3:0}}]};
const base={contactToleranceN:1e-6,contactToleranceMm:1e-7,contactMaxIterations:80,accelerationMmS2:[0,0,0],pressureMPa:0,thermalEnabled:false,trackContactTrials:true,linearSolver:'sparse'};
const normalLaw=(F,k,neg,pos)=>{
 const u=F/k;
 if(neg!==null&&u< -neg)return {u:-neg,negative:-k*neg-F,positive:0};
 if(pos!==null&&u>pos)return {u:pos,negative:0,positive:k*pos*-1+F};
 return {u,negative:0,positive:0};
};
const expectedRoot=(F,contact)=>{const sum=F.map((v,i)=>v+contact[i]);return [...mul(sum,-1),...mul(cross([L,0,0],sum),-1)];}
function gapCase(up){
 const lateral=up==='z'?'y':'z',iUp=axes.indexOf(up),iLat=axes.indexOf(lateral);
 const contacts=[face('R1','NEG',up,.5),face('R2','NEG',lateral,1),face('R2','POS',lateral,2)];
 // Avoid exact contact initiation and use two opposing guide faces plus lifting rest.
 const positions=[[-2,.2],[.8,4],[-3,-2],[-.2,0],[-2,4]];
 const expected=positions.map(([u0,v0],j)=>{
  const F=axisVec(kb*u0,up).map((v,i)=>v+axisVec(kb*v0,lateral)[i]);
  const u=normalLaw(F[iUp],kb,.5,null),v=normalLaw(F[iLat],kb,1,2);
  const B=[0,0,0];B[iUp]=u.u;B[iLat]=v.u;
  const R=[0,0,0];R[iUp]=u.negative;R[iLat]=v.negative-v.positive;
  const normal=[u.negative,v.negative,v.positive];
  return {id:'G'+(j+1),loads:vec(F),B,root:expectedRoot(F,R),faces:contacts.map((c,k)=>({id:c.id,normal:normal[k],clearance:c.gapMm+c.sign*B[axes.indexOf(c.axis)],mode:normal[k]>0?'NORMAL':'OPEN'}))};
 });
 return {id:'GAP-'+up.toUpperCase(),geometry,contacts,baseSettings:{...base,contacts},expected,
   steps:expected.map(e=>({id:e.id,category:'OPERATING',settings:{nodeOverrides:{B:{loads:e.loads}}}}))};
}
function frictionCase(up,kt){
 const iUp=axes.indexOf(up),mu=.3,N=1000,cap=mu*N,contacts=[face('R1','NEG',up,0,mu,kt)],ref0=0;
 // Stage parameters: axial force, vertical force; keep normal target unchanged till lift.
 // First stick: <C; then slip at + and -, unload/reload; lift, modest travel,
 // recontact with same axial position (within pre-slip), then opposite slip.
 const loading=[[100,-N],[1200,-N],[1050,-N],[-500,-N],[500,500],[800,500],[800,-N],[-500,-N]];
 let ref=ref0,work=0,lastMode='INITIAL';
 const expected=loading.map(([Fx,Fup],j)=>{
  const F=axisVec(Fup,up);F[0]=Fx;
  const u=normalLaw(Fup,kb,0,null),C=mu*u.negative;
  let X,Ff=0,p=0,deltaPlastic=0,energy=0,mode='OPEN';
  if(u.negative>0){
   if(kt==null){X=ref;Ff=kx*X-Fx;}
   else{X=(Fx+kt*ref)/(kx+kt);Ff=-kt*(X-ref);}
   if(Math.abs(Ff)<=C)mode='STICK';
   else {mode='SLIP';Ff=-C*Math.sign(Fx-kx*ref);X=(Fx+Ff)/kx;}
   if(kt!=null){p=X+Ff/kt;deltaPlastic=p-ref;energy=Ff*Ff/(2*kt);}
   else{p=X;deltaPlastic=X-ref;}
  }else{X=Fx/kx;p=X;}
  const increment=mode==='SLIP'?Math.max(0,-Ff*deltaPlastic):0;work+=increment;
  const B=axisVec(u.u,up);B[0]=X;const R=axisVec(u.negative,up);R[0]=Ff;
  const row={id:'F'+(j+1),loads:vec(F),B,root:expectedRoot(F,R),mode,from:lastMode,normal:u.negative,friction:axisVec(Ff,'x'),clearance:u.u,plastic:kt==null?null:axisVec(p,'x'),increment,work,energy};
  lastMode=mode;ref=p;return row;
 });
 return {id:'FRIC-'+up.toUpperCase()+'-'+(kt==null?'IDEAL':'FINITE'),geometry,contacts,baseSettings:{...base,contacts},expected,steps:expected.map(e=>({id:e.id,category:'OPERATING',settings:{nodeOverrides:{B:{loads:e.loads}}}}))};
}
export const fixtures=['y','z'].flatMap(up=>[gapCase(up),frictionCase(up,null),frictionCase(up,250000)]);
if(process.argv[1]?.endsWith('contact-oracle.mjs'))writeFileSync(new URL('./contact-oracle.json',import.meta.url),JSON.stringify({geometry,dimensions:{D,t,L,E,nu,A,I,kx,kb},fixtures},null,2)+'\n');
