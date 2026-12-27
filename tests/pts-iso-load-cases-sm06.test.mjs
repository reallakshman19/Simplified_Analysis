import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {runPtsIsoLoadCaseDiagnostic,PTS_CASE_SCHEMA} from '../src/core/ptsIso3d/ptsIsoLoadCaseDiagnostic.js';
import {runInWorker} from '../src/3d-analysis/run/runInWorker.js';
const L=2000,D=100,t=5,E=200000,nu=.3,rho=7850,A=Math.PI/4*(D*D-(D-2*t)**2),I=Math.PI/64*(D**4-(D-2*t)**4),internalA=Math.PI/4*(D-2*t)**2;
const near=(a,b,tol=1e-6)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),a+' != '+b);
function actualWorker(){
 const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'});
 const p={postMessage:x=>w.postMessage(x),terminate:()=>w.terminate()};w.on('message',data=>p.onmessage?.({data}));w.on('error',e=>p.onerror?.(e));return p;
}
function fixture(){
 const geometry={unit:'mm',nodes:[{id:'A',x:0,y:0,z:0,restraint:'ANCHOR'},{id:'B',x:L,y:0,z:0,restraint:'FREE'}],segments:[{id:'P',startNodeId:'A',endNodeId:'B',type:'PIPE',material:'Explicit steel',diameter:D,thickness:t,meta:{densityKgM3:rho,fluidDensityKgM3:0,insulationMm:0}}]};
 const states=[['SUS','SUSTAINED',0,0,0,-9806.65],['OPE1','OPERATING',.001,100,1,-9806.65],['OPE2','OPERATING',.002,100,1,-9806.65],['HYD','HYDROTEST',0,1000,2,-9806.65],['OCC1','OCCASIONAL',0,100,1,5000]].map(([id,category,thermalStrain,fluidDensityKgM3,internalMPa,az])=>({id,category,thermalStrain,fluidDensityKgM3,pressure:{internalMPa,externalMPa:0,axialBasis:'CLOSED_END_EXTENSION'},source:'Independent closed-form benchmark',stateBasis:'TOTAL_INDEPENDENT_EQUILIBRIUM',accelerationMmS2:[0,0,az]}));
 return {schema:PTS_CASE_SCHEMA,scope:{kind:'REFERENCE_FIXTURE',id:'case-states'},geometry,elastic:{modulusMPa:E,poisson:nu},states,ranges:[{id:'EXP',from:'OPE1',to:'OPE2'},{id:'HYD-DELTA',from:'OPE2',to:'HYD'},{id:'OCC-DELTA',from:'OPE1',to:'OCC1'}]};
}
function hand(s){const m=(A*rho+internalA*s.fluidDensityKgM3)*L*1e-9,force=m*s.accelerationMmS2[2]/1000,q=force/L,axial=s.pressure.internalMPa*internalA/A,ex=(1-2*nu)*axial/E;return {mass:m,rz:-force,my:force*L/2,uz:q*L**4/(8*E*I),ux:(s.thermalStrain+ex)*L,hoopInner:s.pressure.internalMPa*(D*D+(D-2*t)**2)/(D*D-(D-2*t)**2)};}
test('actual worker named states: signed cantilever mass, force, moment, deflection and pressure/thermal extension',async()=>{
 const q=fixture(),r=await runInWorker('pts-iso-case-coverage-diagnostic',q,{workerFactory:actualWorker});
 assert.equal(r.status,'CALCULATED',r.message);assert.equal(r.engineeringQualified,false);assert.match(r.inputSha256,/^[a-f0-9]{64}$/);
 for(const s of q.states){
  const x=r.diagnostic.states[s.id],h=hand(s);near(x.engineMassKg,h.mass);near(x.nodes.A.reaction[2],h.rz);near(x.nodes.A.reaction[4],h.my);near(x.nodes.B.displacement[2],h.uz);near(x.nodes.B.displacement[0],h.ux);near(x.members.P.pressure.stress.inner.hoopMPa,h.hoopInner);
  assert.ok(x.globalEquilibrium.every(v=>Math.abs(v)<1e-6));
 }
 assert.equal(r.diagnostic.coverage.length,5);assert.ok(r.diagnostic.coverage.every(x=>x.componentCodeCheck.startsWith('WITHHELD')&&x.ratio===null));
 const exp=r.diagnostic.ranges.EXP;assert.equal(exp.basis,'THERMAL_ONLY_SIGNED_LINEAR_DIFFERENCE');near(exp.nodes.B.displacement[0],2);near(exp.nodes.A.reaction[2],0);
 for(const [key,from,to] of [['HYD-DELTA','OPE2','HYD'],['OCC-DELTA','OPE1','OCC1']]){
  const a=hand(q.states.find(x=>x.id===from)),b=hand(q.states.find(x=>x.id===to)),v=r.diagnostic.ranges[key];near(v.nodes.A.reaction[2],b.rz-a.rz);near(v.nodes.A.reaction[4],b.my-a.my);near(v.nodes.B.displacement[2],b.uz-a.uz);assert.equal(v.basis,'MULTI_EFFECT_SIGNED_STATE_DIFFERENCE_NOT_EXPANSION_RANGE');assert.equal(v.ratio,null);
  const m=r.diagnostic.states[to].members.P.localEndForces.map((n,i)=>n-r.diagnostic.states[from].members.P.localEndForces[i]);m.forEach((n,i)=>near(v.members.P.localEndForces[i],n));
 }
});
test('explicit negative coverage refusals; no invented component/pressure/code authority',async()=>{
 const mutations=[r=>r.states.splice(2,1),r=>r.states[1].id='OPE2',r=>delete r.states[3].fluidDensityKgM3,r=>r.states[3].fluidDensityKgM3=0,r=>r.states[3].pressure.internalMPa=0,r=>r.states[1].pressure.axialBasis='MEMBRANE_ONLY',r=>r.states[1].pressure.externalMPa=1,r=>delete r.states[1].thermalStrain,r=>r.states[0].thermalStrain=.01,r=>r.states[4].thermalStrain=.001,r=>r.states[4].stateBasis='INCREMENT',r=>r.ranges[0].to='unknown',r=>r.geometry.segments[0].type='ELBOW',r=>r.geometry.nodes[0].restraint='FREE',r=>r.scope.kind='CALC_WEIGHT_SNAPSHOT',r=>r.geometry.diagnostics=[{severity:'HOLD'}],r=>r.geometry.segments[0].meta.codeProperties={allowableMPa:200},r=>r.states[1].allowableMPa=200];
 for(const mutate of mutations){const q=fixture();mutate(q);const r=await runPtsIsoLoadCaseDiagnostic(q);assert.equal(r.status,'NOT_QUALIFIED',r.message);assert.equal(r.diagnostic,null);}
});
test('scope digest immutable, stale/cancel unavailable',async()=>{
 const q=fixture(),a=new AbortController();a.abort();
 assert.equal((await runPtsIsoLoadCaseDiagnostic(q,{signal:a.signal})).status,'CANCELLED');
 let calls=0;assert.equal((await runPtsIsoLoadCaseDiagnostic(q,{isCurrent:()=>++calls===1})).status,'STALE');
 const before=structuredClone(q),p=runPtsIsoLoadCaseDiagnostic(q);q.states[0].source='changed';assert.equal((await p).inputSha256,(await runPtsIsoLoadCaseDiagnostic(before)).inputSha256);
});
