/** Independent hidden-contact witness from C26–30 cold Stage1 synthetic input.
 * Force path chosen through inverse exact cantilever flexibility. */
const D=100,t=5,L=1000,E=200000,I=Math.PI*(D**4-(D-2*t)**4)/64,x=[500,1000],g=[.1,.5],k=[1e5,1e5];
const C=x.map(a=>x.map(b=>Math.min(a,b)**2*(3*Math.max(a,b)-Math.min(a,b))/(6*E*I)));
const mul=(a,v)=>a.map(r=>r.reduce((s,x,i)=>s+x*v[i],0));
function solve(A,b){const d=A[0][0]*A[1][1]-A[0][1]*A[1][0];return [(b[0]*A[1][1]-b[1]*A[0][1])/d,(A[0][0]*b[1]-A[1][0]*b[0])/d];}
const F=[[.1,2],[-1,-5]].map(u=>solve(C,u));
export function hiddenReference(f){
 const loads=F[0].map((v,i)=>v+f*(F[1][i]-v)),u0=mul(C,loads);
 for(let mask=0;mask<4;mask++){
  const active=[!!(mask&1),!!(mask&2)],M=C.map((r,i)=>r.map((v,j)=>active[i]?v+(i===j?1/k[i]:0):+(i===j)));
  const reaction=solve(M,active.map((a,i)=>a?-g[i]-u0[i]:0)),u=mul(C,loads.map((v,i)=>v+reaction[i]));
  if(active.every((a,i)=>a?reaction[i]>=-1e-7:u[i]+g[i]>=-1e-9))return {reaction,u,rootZ:-loads.reduce((s,v,i)=>s+v+reaction[i],0),rootMy:loads.reduce((s,v,i)=>s+x[i]*(v+reaction[i]),0)};
 }
 throw Error('No independent active set');
}
export function hiddenInput(){
 const pipe=(id,a,b)=>({id,type:'PIPE',startNodeId:a,endNodeId:b,diameter:D,thickness:t,material:'Carbon Steel',meta:{massKg:0,modulusMPa:E,poisson:.3,fluidDensityKgM3:0,insulationThicknessMm:0,insulationDensityKgM3:0,stiffnessFactor:1}});
 return {geometry:{unit:'mm',nodes:[{id:'A',x:0,y:0,z:0,restraint:'ANCHOR'},{id:'M',x:500,y:0,z:0},{id:'T',x:L,y:0,z:0}],segments:[pipe('AM','A','M'),pipe('MT','M','T')]},baseSettings:{thermalEnabled:false,pressureMPa:0,includeNodeLoads:true,includeMovements:false,caseMechanicalFactor:1,caseThermalFactor:0,accelerationMmS2:[0,0,0],contactToleranceN:1e-8,contactToleranceMm:1e-9,linearSolver:'dense',contacts:['M','T'].map((nodeId,i)=>({id:['inner','outer'][i],nodeId,normal:[0,0,1],bilateral:false,gapMm:g[i],normalStiffnessNPerMm:k[i],frictionCoefficient:0}))},steps:F.map((force,i)=>({id:'h'+i,settings:{nodeLoadTerms:['M','T'].flatMap((nodeId,j)=>[{nodeId,dof:'x',value:0,mode:'REPLACE'},{nodeId,dof:'z',value:force[j],mode:'REPLACE'}])}}))};
}
