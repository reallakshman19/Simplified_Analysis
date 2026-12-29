import test from 'node:test';
import assert from 'node:assert/strict';
import {DYNAMIC_SCHEMA,runPtsIsoDynamicDiagnostic,validatePtsIsoDynamicRequest} from '../src/core/ptsIso3d/ptsIsoDynamicDiagnostic.js';
const near=(actual,expected,tol=1e-5)=>assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<=tol*Math.max(Math.abs(expected),1e-10),`${actual} != ${expected}`);
const L=2000,D=100,t=5,E=200000,rho=7850,A=Math.PI*(D*D-(D-2*t)**2)/4,I=Math.PI*(D**4-(D-2*t)**4)/64;
function fixture(n=8,tipKg=0){
 const nodes=Array.from({length:n+1},(_,i)=>({id:'N'+i,x:L*i/n,y:0,z:0,restraint:i===0?'ANCHOR':'FREE'}));
 const segments=nodes.slice(1).map((v,i)=>({id:'P'+i,startNodeId:nodes[i].id,endNodeId:v.id,type:'PIPE',material:'Explicit',diameter:D,thickness:t,meta:{modulusMPa:E,shearModulusMPa:E/2.6,poisson:.3,thermalStrain:0,explicitModulusOverride:true,explicitStrainOverride:true,densityKgM3:rho,fluidDensityKgM3:0,insulationMm:0,insulationDensityKgM3:0}}));
 return {schema:DYNAMIC_SCHEMA,methodId:'modal-frame-3d',scope:{kind:'REFERENCE_FIXTURE',id:'cantilever'},geometry:{unit:'mm',nodes,segments},settings:{accelerationMmS2:[0,0,0],thermalEnabled:false,pressureMPa:0,modulusMPa:E,shearModulusMPa:E/2.6,poisson:.3,linearSolver:'sparse',componentRows:[]},modal:{count:Math.min(12,6*n),algorithm:'sparse'},mass:{basis:'CONSISTENT_EULER_BERNOULLI_PLUS_EXPLICIT_TRANSLATIONAL_POINT_MASS',nodeMassesKg:tipKg?[{nodeId:'N'+n,massKg:tipKg}]:[]}};
}
const spectrum=(r,axis='X',method='SRSS')=>({...r,methodId:'response-spectrum-3d',spectrum:{axis,method,dampingRatio:.05,source:'Closed form constant pseudo acceleration',ordinate:'PSEUDO_ACCELERATION',units:'mm/s2',points:[{periodSec:0,accelerationMmS2:1000},{periodSec:10,accelerationMmS2:1000}]}});
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const unit=a=>a.map(x=>x/Math.sqrt(dot(a,a)));
function roots(tip){
 const ratio=tip/(rho*A*L*1e-9);
 const f=b=>1+Math.cos(b)*Math.cosh(b)+ratio*b*(Math.cos(b)*Math.sinh(b)-Math.sin(b)*Math.cosh(b));
 let a=0,arr=[];for(let b=.02;b<20&&arr.length<3;b+=.02){if(f(a)*f(b)<0){let lo=a,hi=b;for(let i=0;i<65;i++){const m=(lo+hi)/2;if(f(lo)*f(m)<=0)hi=m;else lo=m;}arr.push((lo+hi)/2);}a=b;}return arr;
}
test('10 independent modal families: frequency, mass, transverse repeated-mode subspace, energy and residual',async()=>{
 for(const [n,tip] of [[4,0],[8,0],[16,0],[32,0],[64,0],[32,0],[32,5],[32,10],[32,20],[32,40]]){
  const q=fixture(n,tip),r=await runPtsIsoDynamicDiagnostic(q);assert.equal(r.status,'CALCULATED',r.message);
  const m=r.diagnostic.modal;near(m.totalMassKg,rho*A*L*1e-9+tip);
  for(const b of roots(tip)){
   const f=b*b/(2*Math.PI*(L/1000)**2)*Math.sqrt(E*1e6*I*1e-12/(rho*A*1e-6));
   const sig=(Math.cosh(b)+Math.cos(b))/(Math.sinh(b)+Math.sin(b)),shape=x=>Math.cosh(b*x)-Math.cos(b*x)-sig*(Math.sinh(b*x)-Math.sin(b*x));
   const refs=[0,1].map(axis=>unit(q.geometry.nodes.flatMap((_,i)=>[0,1].map(k=>k===axis?shape(i/n):0))));
   const candidates=m.modes.filter(x=>Math.abs(x.frequencyHz/f-1)<.12).map(x=>{const v=unit(q.geometry.nodes.flatMap(node=>x.shape[node.id].slice(1,3)));return {x,v,score:refs.reduce((s,ref)=>s+dot(v,ref)**2,0)};}).filter(x=>Number.isFinite(x.score)).sort((a,b)=>b.score-a.score);
   const pair=candidates.slice(0,2);assert.equal(pair.length,2);pair.forEach(({x})=>near(x.frequencyHz,f,n===4?.05:n===8?.015:.01));
   const v=pair[0].v,w0=pair[1].v,w=unit(w0.map((x,i)=>x-dot(w0,v)*v[i]));
   for(const ref of refs)assert.ok(dot(v,ref)**2+dot(w,ref)**2>=.98);
  }
  for(const x of m.modes){assert.ok(x.residual<=1e-7);near(x.rayleighEigenvalue,x.eigenvalue,1e-6);}
  assert.equal(m.independentMAC,'NOT_EVALUATED_RUNTIME_REFERENCE_NOT_PROVIDED');
 }
});
test('one-member cantilever full modes axial spectrum: closed form consistent mass displacement and force',async()=>{
 const q=spectrum(fixture(1));q.modal.algorithm='dense';
 const r=await runPtsIsoDynamicDiagnostic(q);assert.equal(r.status,'CALCULATED',r.message);
 const s=r.diagnostic.spectrum,m=r.diagnostic.modal;
 const u=rho*L*L*1000/(2*E*1e12);
 near(s.combinedNodeMagnitude.N1[0],u);near(s.combinedMemberLocalForceMagnitude.P0.absoluteLocalEndForce[6],E*A/L*u);
 near(s.effectiveMassKg,.75*m.totalMassKg);
 assert.equal(s.forceSignStatus,'ABSOLUTE_COMPONENT_ENVELOPE_NOT_SIMULTANEOUS_SIGNED_LOAD');
});
test('CQC signed modal component cross products, including opposing signs, independently reassembled',async()=>{
 const q=spectrum(fixture(8),'Z','CQC'),r=await runPtsIsoDynamicDiagnostic(q);assert.equal(r.status,'CALCULATED',r.message);
 const {modal:m,spectrum:s}=r.diagnostic,vec=s.signedModalDisplacements.map(x=>x.displacement.N8[2]);
 assert.ok(vec.some(x=>x>1e-6)&&vec.some(x=>x< -1e-6));
 let variance=0;
 for(let i=0;i<vec.length;i++)for(let j=0;j<vec.length;j++){
  const ratio=m.modes[i].frequencyHz/m.modes[j].frequencyHz,z=.05;
  const correlation=8*z*z*(1+ratio)*ratio**1.5/((1-ratio*ratio)**2+4*z*z*ratio*(1+ratio)**2);
  variance+=vec[i]*vec[j]*correlation;
 }
 near(s.combinedNodeMagnitude.N8[2],Math.sqrt(variance));
 assert.equal(s.directionalCombination,'NOT_EVALUATED');
});
test('refuses missing, guessed, held, malformed, disconnected, partial or uncovered input',async()=>{
 const cases=[r=>delete r.mass,r=>delete r.spectrum.dampingRatio,r=>delete r.spectrum.source,r=>r.spectrum.points.reverse(),r=>r.spectrum.method='AUTO',r=>r.scope.kind='CALC_WEIGHT_SNAPSHOT',r=>r.geometry.nodes[0].restraint='FREE',r=>r.geometry.nodes[1].meta={sourceSupportEvidence:'unreviewed'},r=>r.geometry.diagnostics=[{severity:'HOLD'}],r=>r.geometry.segments.splice(1,1),r=>r.settings.contacts=[],r=>r.geometry.segments[0].meta.fluidDensityKgM3=null,r=>r.mass.nodeMassesKg=[{nodeId:'missing',massKg:1}],r=>r.spectrum.points=[{periodSec:0,accelerationMmS2:1000},{periodSec:.00001,accelerationMmS2:1000}],r=>r.modal.count=13,r=>r.settings.pressureMPa=1];
 for(const mutate of cases){const q=spectrum(fixture());mutate(q);const r=await runPtsIsoDynamicDiagnostic(q);assert.equal(r.status,'NOT_QUALIFIED',r.message);assert.equal(r.diagnostic,null);}
});
test('cancellation and stale input with immutable receipt; does not alter existing defaults',async()=>{
 const q=fixture(),abort=new AbortController();abort.abort();
 assert.equal((await runPtsIsoDynamicDiagnostic(q,{signal:abort.signal})).status,'CANCELLED');
 assert.equal((await runPtsIsoDynamicDiagnostic(q,{isCurrent:()=>false})).status,'STALE');
 let calls=0;assert.equal((await runPtsIsoDynamicDiagnostic(q,{isCurrent:()=>++calls===1})).status,'STALE');
 const before=JSON.stringify(q),promise=runPtsIsoDynamicDiagnostic(q);q.scope.id='edited';const actual=await promise,original=await runPtsIsoDynamicDiagnostic(JSON.parse(before));assert.equal(actual.inputSha256,original.inputSha256);assert.equal(actual.engineeringQualified,false);
 assert.equal(validatePtsIsoDynamicRequest(JSON.parse(before)).ok,true);
});
test('piecewise linear interpolation at independently calculated axial period, no extrapolation',async()=>{
 const q=spectrum(fixture(1));q.modal.algorithm='dense';
 const omega=Math.sqrt(3*E*1e12/(rho*L*L)),period=2*Math.PI/omega;
 q.spectrum.points=[{periodSec:0,accelerationMmS2:200},{periodSec:period*2,accelerationMmS2:1800},{periodSec:20,accelerationMmS2:1800}];
 const r=await runPtsIsoDynamicDiagnostic(q);assert.equal(r.status,'CALCULATED',r.message);
 const s=r.diagnostic.spectrum,m=r.diagnostic.modal,axial=m.modes.find(x=>x.participation[0].effectiveMassKg>.5*m.totalMassKg);
 near(axial.frequencyHz,1/period);near(s.coveredModes.find(x=>x.mode===axial.mode).accelerationMmS2,1000);
 near(s.combinedNodeMagnitude.N1[0],1.5*1000/(omega*omega));
});
