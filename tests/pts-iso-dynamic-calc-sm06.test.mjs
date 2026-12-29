import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {readFileSync} from 'node:fs';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';
import {runPtsCalcDynamicDiagnostic} from '../src/3d-analysis/run/ptsIsoDynamicCalcDiagnostic.js';
import {runTaskInline} from '../src/3d-analysis/run/tasks.js';
function actualWorker(){
 const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'});
 const p={postMessage:x=>w.postMessage(x),terminate:()=>w.terminate()};
 w.on('message',data=>p.onmessage?.({data}));w.on('error',e=>p.onerror?.(e));return p;
}
const pipe={type:'PIPE',od_mm:114.3,wall_mm:6.02,material:'A106-B',materialDensity_kg_m3:7850,contents:{fluidDensity_kg_m3:0},insulation:{thickness_mm:0},operating:{designTemperature_C:20,designPressure_barg:0,pressure_barg:0,temperature_C:20}};
const options={methodId:'response-spectrum-3d',modulusMPa:200000,poisson:.3,count:6,algorithm:'dense',unloadedBasis:true,massComplete:true,nodeMassesKg:[{nodeId:'B',massKg:10}],spectrum:{axis:'X',method:'CQC',dampingRatio:.05,source:'Analytical constant curve',ordinate:'PSEUDO_ACCELERATION',units:'mm/s2',points:[{periodSec:0,accelerationMmS2:1000},{periodSec:10,accelerationMmS2:1000}]}};
function fixture(){
 const s=useSketchStore.getState();assert.ok(s.applyNativeDocument({version:1,projectFrame:{upAxis:'Z',lengthUnit:'mm'},nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[3000,0,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:pipe}],sourceModel:null}));assert.ok(pushSketchToCalc());return useAnalysisStore.getState();
}
test('live full authored archive, separate diagnostic worker entry and unchanged native state',async()=>{
 const before=fixture();
 const result=await runPtsCalcDynamicDiagnostic({readState:useAnalysisStore.getState,options,workerFactory:actualWorker});
 assert.equal(result.status,'CALCULATED',result.message);assert.equal(result.hostReceipt.scopeBinding,'HOST_CHECKED_FULL_SOURCE_INDEPENDENT_ARCHIVE');assert.match(result.hostReceipt.archiveSha256,/^[a-f0-9]{64}$/);
 const expected=Math.PI/4*(114.3**2-(114.3-2*6.02)**2)*3000*7850/1e9+10;
 assert.ok(Math.abs(result.diagnostic.modal.totalMassKg-expected)<1e-7);
 const after=useAnalysisStore.getState();for(const k of ['overallResult','inputReceipt','calcMethod','supportLoadMethod','modesResult'])assert.equal(after[k],before[k]);
});
test('archive/authority/mass/pressure hold and stale publication suppression',async()=>{
 const state=fixture(),mutations=[s=>{s.archivedSourceSketch.document.nodes.B.pos=[3001,0,0];},s=>{s.nodes.B.pos=[3001,0,0];},s=>{s.sourceArchiveRequired=true;},s=>{s.loadCases.pressure.value=1;},s=>{s.sourceCriticalHolds=['S-05 test'];},s=>{s.archivedSourceSketch.scope='CONNECTED_SELECTION';}];
 for(const [index,mutate] of mutations.entries()){const s=structuredClone(Object.fromEntries(Object.entries(state).filter(([,v])=>typeof v!=='function')));mutate(s);let invoked=false;const r=await runPtsCalcDynamicDiagnostic({readState:()=>s,options,run:()=>{invoked=true;throw Error('unexpected');}});assert.equal(r.status,'NOT_QUALIFIED');assert.equal(invoked,false,'mutation '+index);}
 let live=state;const stale=await runPtsCalcDynamicDiagnostic({readState:()=>live,options,run:async(...args)=>{const r=await runTaskInline(...args);live={...live,analysisRevision:live.analysisRevision+1};return r;}});assert.equal(stale.status,'STALE');
});

test('actual WT01 UXML source HOLD cannot enter separate dynamic worker',async()=>{
 const source=prepareSourceImport('uxml',readFileSync(new URL('./fixtures/uxml/editor-wt01-c2.uxml',import.meta.url),'utf8'),{verticalAxis:'Z'});
 const input=buildSketchAnalysisInput(source);
 useAnalysisStore.getState().importFromSketcher(input.nodes,input.segments,{...input.settings,deferRun:true});
 let invoked=false;
 const result=await runPtsCalcDynamicDiagnostic({readState:useAnalysisStore.getState,options,run:()=>{invoked=true;throw Error('unexpected');}});
 assert.equal(result.status,'NOT_QUALIFIED');assert.equal(invoked,false);assert.match(result.message,/S-05/);
});

test('wrong-worker digest must refuse before exposing any diagnostic',async()=>{
 const state=fixture();const r=await runPtsCalcDynamicDiagnostic({readState:()=>state,options,run:async(...args)=>({...await runTaskInline(...args),inputSha256:'0'.repeat(64)})});
 assert.equal(r.status,'NOT_QUALIFIED');assert.equal(r.diagnostic,null);assert.match(r.message,/exact reviewed dynamic request/);
});
