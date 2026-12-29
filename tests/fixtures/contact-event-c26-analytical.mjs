// Independent cantilever tip-force equilibrium (no solver or return map imports).
const D=100,t=5,L=1000,E=200000,mass=100;
const A=Math.PI*(D**2-(D-2*t)**2)/4,I=Math.PI*(D**4-(D-2*t)**4)/64;
const kb=3*E*I/L**3,ka=E*A/L;
const variants=[
 {id:'upright-sticking',n:1,gap:.4,kn:7000,kt:12000,mu:.9},
 {id:'mirrored-sticking',n:-1,gap:.23,kn:3400,kt:15000,mu:1.25},
 {id:'upright-sliding',n:1,gap:.35,kn:6000,kt:20000,mu:.12},
 {id:'mirrored-sliding',n:-1,gap:.6,kn:9000,kt:8500,mu:.21}
];
const paths=[
 // Entries are total axial force and signed normal loading expressed in
 // multiples of the independent zero-clearance seating force.
 [[0,0],[12000,4],[-8000,-1],[6000,3],[0,0]],
 [[0,0],[-17000,3.7],[11000,2.2],[2500,.5],[-13000,4.2],[3000,2.5]],
 [[0,0],[10000,.7],[16000,1.2],[-20000,4.8],[5000,.4],[-5000,4.5]],
 [[0,0],[-7500,.6],[15000,.999999],[-12000,1.000001],[18000,2.5],[-3000,-.3],[14000,3]],
 [[0,0],[3000,-.2],[8000,.8],[10000,1,'near-open'],[10000,1,'near-closed'],[14000,2.7],[10000,.1]]
];
export const cases=variants.flatMap(v=>paths.map((p,i)=>({id:v.id+'-'+(i+1),v,p})));
export const tolerances=[{contactToleranceN:1e-8,contactToleranceMm:1e-9},{contactToleranceN:1e-6,contactToleranceMm:1e-7}];
export function fixture(c,tolerance){
 const {v,p}=c,geometry={unit:'mm',nodes:[{id:'A',x:0,y:0,z:0,restraint:'ANCHOR'},{id:'B',x:L,y:0,z:0,meta:{massKg:mass}}],segments:[{id:'AB',type:'PIPE',startNodeId:'A',endNodeId:'B',diameter:D,thickness:t,material:'Carbon Steel',meta:{massKg:0,modulusMPa:E,poisson:.3,fluidDensityKgM3:0,insulationThicknessMm:0,insulationDensityKgM3:0,stiffnessFactor:1}}]};
 const loads=p.map(([x,m,near])=>[x,-kb*v.gap*m+(near==='near-open'?1e-5:near==='near-closed'?-1e-5:0)]);
 const contact={id:'shoe',nodeId:'B',normal:[0,0,v.n],bilateral:false,gapMm:v.gap,normalStiffnessNPerMm:v.kn,frictionCoefficient:v.mu,tangentialStiffnessNPerMm:v.kt};
 const baseSettings={thermalEnabled:false,pressureMPa:0,includeNodeLoads:false,includeMovements:false,caseMechanicalFactor:1,caseThermalFactor:0,linearSolver:'dense',contacts:[contact],...tolerance};
 const steps=loads.map(([x,z],i)=>({id:'step-'+i,settings:{accelerationMmS2:[10*x,0,10*z*v.n]}}));
 return {input:{geometry,baseSettings,steps},loads};
}
export function oracle(c,loads){
 const {v}=c,close=-kb*v.gap;
 let p=0,old=loads[0];
 return loads.map(([Fx,Fn],i)=>{
  const before=old[1]<close,after=Fn<close,R=Math.max(0,(close-Fn)*v.kn/(kb+v.kn));
  let event=null;
  if(i&&before!==after){const fraction=(close-old[1])/(Fn-old[1]);const fx=old[0]+fraction*(Fx-old[0]);event={kind:after?'SEAT':'LIFT_OFF',fraction,referenceX:fx/ka};if(after)p=event.referenceX;}
  let x=Fx/ka,fr=0;
  if(after){
   x=(Fx+v.kt*p)/(ka+v.kt);fr=-v.kt*(x-p);
   const cap=v.mu*R;
   if(Math.abs(fr)>cap){fr=Math.sign(fr)*cap;x=(Fx+fr)/ka;p=x+fr/v.kt;}
  }else p=x;
  const q=(Fn+R)/kb,rootX=-(Fx+fr),rootZ=-v.n*(Fn+R),rootMy=L*v.n*(Fn+R);
  old=[Fx,Fn];
  return {R,x,z:v.n*q,fr,rootX,rootZ,rootMy,p,event};
 });
}
