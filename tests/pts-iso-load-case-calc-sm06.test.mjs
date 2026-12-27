import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {readFileSync} from 'node:fs';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';
import {runPtsCalcLoadCaseDiagnostic} from '../src/3d-analysis/run/ptsIsoLoadCaseCalcDiagnostic.js';
import {runTaskInline} from '../src/3d-analysis/run/tasks.js';
function actualWorker(){const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'});const p={postMessage:x=>w.postMessage(x),terminate:()=>w.terminate()};w.on('message',data=>p.onmessage?.({data}));w.on('error',e=>p.onerror?.(e));return p;}
const pipe={type:'PIPE',od_mm:114.3,wall_mm:6.02,material:'A106-B',materialDensity_kg_m3:7850,contents:{fluidDensity_kg_m3:0},insulation:{thickness_mm:0},operating:{designTemperature_C:20,designPressure_barg:0,pressure_barg:0,temperature_C:20}};
function fixture(){const s=useSketchStore.getState();assert.ok(s.applyNativeDocument({version:1,projectFrame:{upAxis:'Z',lengthUnit:'mm'},nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[3000,0,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:pipe}],sourceModel:null}));assert.ok(pushSketchToCalc());return useAnalysisStore.getState();}
const options={modulusMPa:200000,poisson:.3,separateStates:true,massComplete:true,states:[['SUS','SUSTAINED',0,0,0,-9806.65],['OPE1','OPERATING',.001,100,1,-9806.65],['OPE2','OPERATING',.002,100,1,-9806.65],['HYD','HYDROTEST',0,1000,2,-9806.65],['OCC1','OCCASIONAL',0,100,1,5000]].map(([id,category,thermalStrain,fluidDensityKgM3,internalMPa,az])=>({id,category,thermalStrain,fluidDensityKgM3,source:'Hand control',accelerationMmS2:[0,0,az],stateBasis:'TOTAL_INDEPENDENT_EQUILIBRIUM',pressure:{internalMPa,externalMPa:0,axialBasis:'CLOSED_END_EXTENSION'}})),ranges:[{id:'EXP',from:'OPE1',to:'OPE2'}]};
test('actual worker exact full authored archive and source-independent case states, unchanged native receipt/results',async()=>{
 const before=fixture(),out=await runPtsCalcLoadCaseDiagnostic({readState:useAnalysisStore.getState,options,workerFactory:actualWorker});
 assert.equal(out.status,'CALCULATED',out.message);assert.equal(out.hostReceipt.scopeBinding,'HOST_CHECKED_FULL_SOURCE_INDEPENDENT_ARCHIVE');
 assert.match(out.hostReceipt.archiveSha256,/^[a-f0-9]{64}$/);assert.match(out.inputSha256,/^[a-f0-9]{64}$/);assert.equal(out.diagnostic.coverage.length,5);
 const expected=(Math.PI/4*((114.3**2-(114.3-2*6.02)**2)*7850+(114.3-2*6.02)**2*1000))*3000*1e-9;
 assert.ok(Math.abs(out.diagnostic.states.HYD.engineMassKg-expected)<1e-6);
 assert.ok(Math.abs(out.diagnostic.ranges.EXP.nodes.B.displacement[0]-3)<1e-7);
 const after=useAnalysisStore.getState();for(const k of ['overallResult','inputReceipt','calcMethod','supportLoadMethod','modesResult','loadCases'])assert.equal(after[k],before[k]);
});
test('ISO07 host bound per member and nodal case overrides; forged achieved properties refuse',async()=>{
 const state=fixture(),o=structuredClone(options);o.states[2].memberOverrides={P:{thermalStrain:.004,modulusMPa:100000,fluidDensityKgM3:200}};o.states[2].nodeOverrides={B:{loads:{x:1000,y:0,z:0,rx:0,ry:0,rz:0}}};
 const result=await runPtsCalcLoadCaseDiagnostic({readState:useAnalysisStore.getState,options:o,workerFactory:actualWorker});
 assert.equal(result.status,'CALCULATED',result.message);const r=result.diagnostic.states.OPE2.members.P;assert.equal(r.caseProperties.modulusMPa,100000);assert.equal(r.caseProperties.thermalStrain,.004);assert.ok(Math.abs(r.caseProperties.fluidMassKg-Math.PI/4*(114.3-2*6.02)**2*3000*200*1e-9)<1e-7);
 const invalid=await runPtsCalcLoadCaseDiagnostic({readState:()=>state,options:o,run:async(...args)=>{const r=await runTaskInline(...args);r.diagnostic.states.OPE2.members.P.caseProperties.thermalStrain=0;return r;}});assert.equal(invalid.status,'NOT_QUALIFIED');
});
test('host authority, archived/live property mismatch, unsupported source and forged receipts refuse; staleness suppressed',async()=>{
 const state=fixture(),safe=Object.fromEntries(Object.entries(state).filter(([,v])=>typeof v!=='function'));
 const mutations=[s=>{s.archivedSourceSketch.document.nodes.B.pos=[3001,0,0];},s=>{s.nodes.B.pos=[3001,0,0];},s=>{s.sourceArchiveRequired=true;},s=>{s.loadCases.pressure.value=1;},s=>{s.sourceCriticalHolds=['S-05 test'];},s=>{s.archivedSourceSketch.scope='CONNECTED_SELECTION';},s=>{s.segments[0].materialDensity_kg_m3=7800;},s=>{s.segments[0].fluidDensity_kg_m3=1000;s.segments[0].contents={fluidDensity_kg_m3:1000};}];
 for(const [i,mutate] of mutations.entries()){const s=structuredClone(safe);mutate(s);let invoked=false;const r=await runPtsCalcLoadCaseDiagnostic({readState:()=>s,options,run:()=>{invoked=true;throw Error('unexpected');}});assert.equal(r.status,'NOT_QUALIFIED');assert.equal(invoked,false,'mutation '+i);}
 const bad=await runPtsCalcLoadCaseDiagnostic({readState:()=>state,options,run:async(...args)=>({...await runTaskInline(...args),inputSha256:'0'.repeat(64)})});assert.equal(bad.status,'NOT_QUALIFIED');assert.match(bad.message,/exact reviewed/);
 const duplicate=await runPtsCalcLoadCaseDiagnostic({readState:()=>state,options,run:async(...args)=>{const r=await runTaskInline(...args);r.diagnostic.coverage[0]=r.diagnostic.coverage[1];return r;}});assert.equal(duplicate.status,'NOT_QUALIFIED');
 let live=state;const stale=await runPtsCalcLoadCaseDiagnostic({readState:()=>live,options,run:async(...args)=>{const r=await runTaskInline(...args);live={...live,analysisRevision:live.analysisRevision+1};return r;}});assert.equal(stale.status,'STALE');
 const abort=new AbortController();abort.abort();const cancel=await runPtsCalcLoadCaseDiagnostic({readState:()=>state,options,signal:abort.signal});assert.equal(cancel.status,'CANCELLED');
});
test('WT01 actual UXML source HOLD cannot reach named case worker',async()=>{
 const source=prepareSourceImport('uxml',readFileSync(new URL('./fixtures/uxml/editor-wt01-c2.uxml',import.meta.url),'utf8'),{verticalAxis:'Z'});const input=buildSketchAnalysisInput(source);useAnalysisStore.getState().importFromSketcher(input.nodes,input.segments,{...input.settings,deferRun:true});
 let invoked=false;const result=await runPtsCalcLoadCaseDiagnostic({readState:useAnalysisStore.getState,options,run:()=>{invoked=true;throw Error('unexpected');}});
 assert.equal(result.status,'NOT_QUALIFIED');assert.equal(invoked,false);assert.match(result.message,/S-05/);
});
import {makeNamedCaseInputProfile,namedCaseProfileCurrent} from '../src/3d-analysis/run/ptsIsoLoadCaseCalcDiagnostic.js';
import {blank,readNamedCaseInputProfile,options as draftOptions} from '../src/3d-analysis/advanced/namedCaseInputProfile.js';
import {buildCalc3DProject,parseCalc3DProject} from '../src/3d-analysis/project/calc3DProject.js';
import {lastBackgroundRun,lastCodeStressRun} from '../src/3d-analysis/store/runAnalysis.js';
test('named case project save/reopen restores input profile, never saved result; changed geometry cannot reuse',async()=>{
 fixture();await lastBackgroundRun();await lastCodeStressRun();const s=useAnalysisStore.getState(),d=blank();Object.assign(d,{modulus:'200000',poisson:'.3',separateStates:true,massComplete:true,ranges:options.ranges});
 d.states=options.states.map((q,i)=>({...d.states[i],source:q.source,ax:String(q.accelerationMmS2[0]),ay:String(q.accelerationMmS2[1]),az:String(q.accelerationMmS2[2]),strain:String(q.thermalStrain),fluid:String(q.fluidDensityKgM3),pressure:String(q.pressure.internalMPa),axialBasis:q.pressure.axialBasis}));
 d.states[2].memberOverrides=JSON.stringify({P:{thermalStrain:.004,modulusMPa:100000,fluidDensityKgM3:200}});
 const p=await makeNamedCaseInputProfile(s,null,d);assert.ok(await namedCaseProfileCurrent(s,null,p));useAnalysisStore.setState({namedCaseInputProfile:p});
 const saved=buildCalc3DProject(useAnalysisStore.getState());assert.deepEqual(saved.namedCaseInputProfile,p);assert.equal(saved.namedCaseInputProfile.result,undefined);
 const parsed=parseCalc3DProject(JSON.stringify(saved));assert.deepEqual(parsed.namedCaseInputProfile,p);
 assert.ok(useAnalysisStore.getState().loadCalc3DProject(parsed));await lastBackgroundRun();await lastCodeStressRun();
 const live=useAnalysisStore.getState();assert.ok(await namedCaseProfileCurrent(live,null,p));assert.deepEqual(live.namedCaseInputProfile,p);
 const result=await runPtsCalcLoadCaseDiagnostic({readState:useAnalysisStore.getState,options:draftOptions(p.draft),workerFactory:actualWorker});assert.equal(result.status,'CALCULATED',result.message);assert.equal(result.diagnostic.states.OPE2.members.P.caseProperties.modulusMPa,100000);
 const edited={...live,nodes:{...live.nodes,B:{...live.nodes.B,pos:[3001,0,0]}}};assert.equal(await namedCaseProfileCurrent(edited,null,p),false);
 assert.throws(()=>readNamedCaseInputProfile({...p,result:{status:'CALCULATED'}}),/Invalid/);
});
