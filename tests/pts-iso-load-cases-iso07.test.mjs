import test from 'node:test';import assert from 'node:assert/strict';import {Worker} from 'node:worker_threads';
import {runPtsIsoLoadCaseDiagnostic,PTS_CASE_SCHEMA} from '../src/core/ptsIso3d/ptsIsoLoadCaseDiagnostic.js';import {runInWorker} from '../src/3d-analysis/run/runInWorker.js';
const D=100,t=5,E=200000,L=1000,A=Math.PI/4*(D*D-(D-2*t)**2),Ai=Math.PI/4*(D-2*t)**2;
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-6*Math.max(1,Math.abs(b)),a+' != '+b);
function fixture(){
 const geometry={unit:'mm',nodes:[{id:'A',x:0,y:0,z:0,restraint:'ANCHOR'},{id:'B',x:L,y:0,z:0,restraint:'FREE'},{id:'C',x:2*L,y:0,z:0,restraint:'FREE'}],segments:[['P','A','B'],['Q','B','C']].map(([id,startNodeId,endNodeId])=>({id,startNodeId,endNodeId,type:'PIPE',material:'Explicit steel',diameter:D,thickness:t,meta:{densityKgM3:7850,fluidDensityKgM3:0,insulationMm:0}}))};
 const states=[['SUS','SUSTAINED'],['OPE1','OPERATING'],['OPE2','OPERATING'],['HYD','HYDROTEST'],['OCC1','OCCASIONAL']].map(([id,category])=>({id,category,source:'Independent two-segment control',stateBasis:'TOTAL_INDEPENDENT_EQUILIBRIUM',accelerationMmS2:[0,0,0],thermalStrain:0,fluidDensityKgM3:id==='HYD'?1000:0,pressure:{internalMPa:id==='HYD'?1:0,externalMPa:0,axialBasis:'CLOSED_END_EXTENSION'}}));
 states[2].memberOverrides={P:{thermalStrain:.001,fluidDensityKgM3:100},Q:{thermalStrain:.003,modulusMPa:100000,fluidDensityKgM3:900}};
 states[2].nodeOverrides={C:{loads:{x:2000,y:0,z:0,rx:0,ry:0,rz:0}}};return {schema:PTS_CASE_SCHEMA,scope:{kind:'REFERENCE_FIXTURE',id:'case-overrides'},geometry,elastic:{modulusMPa:E,poisson:.3},states,ranges:[{id:'RANGE',from:'OPE1',to:'OPE2'}]};
}
const worker=()=>{const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'}),p={postMessage:x=>w.postMessage(x),terminate:()=>w.terminate()};w.on('message',data=>p.onmessage?.({data}));w.on('error',e=>p.onerror?.(e));return p;};
test('ISO07 exact actual worker case-specific member strain/stiffness, distributed density and signed node load',async()=>{
 const input=fixture(),out=await runInWorker('pts-iso-case-coverage-diagnostic',input,{workerFactory:worker});assert.equal(out.status,'CALCULATED',out.message);
 const s=out.diagnostic.states.OPE2;near(s.nodes.A.reaction[0],-2000);near(s.nodes.B.displacement[0],1+2000*L/(E*A));near(s.nodes.C.displacement[0],4+2000*L/(E*A)+2000*L/(100000*A));near(s.engineMassKg,(2*A*7850+(100+900)*Ai)*L*1e-9);assert.equal(out.diagnostic.ranges.RANGE.basis,'MULTI_EFFECT_SIGNED_STATE_DIFFERENCE_NOT_EXPANSION_RANGE');assert.equal(out.diagnostic.coverage.length,10);assert.equal(out.engineeringQualified,false);assert.deepEqual(s.input,input.states[2]);
});
test('ISO07 member/node override refusals: stale ID, partial load, nonzero SUS strain, Hydro fluid and unsupported pressure',async()=>{
 for(const mutate of [q=>q.states[2].memberOverrides.X={thermalStrain:.1},q=>q.states[2].nodeOverrides.C.loads={x:1},q=>q.states[0].memberOverrides={P:{thermalStrain:.001}},q=>q.states[3].memberOverrides={P:{fluidDensityKgM3:1}},q=>q.states[2].memberOverrides.P.pressure={internalMPa:2},q=>q.states[2].memberOverrides.P.modulusMPa=-1,q=>q.states[2].nodeOverrides.C.restraint={x:true}]){
  const q=fixture();mutate(q);const r=await runPtsIsoLoadCaseDiagnostic(q);assert.equal(r.status,'NOT_QUALIFIED',r.message);assert.equal(r.diagnostic,null);
 }
});
