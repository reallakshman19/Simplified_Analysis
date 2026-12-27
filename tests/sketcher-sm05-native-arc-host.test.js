import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {readFileSync} from 'node:fs';
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {runPtsCalcNativeArc,reviewNativeArcCalc} from '../src/3d-analysis/run/ptsCalcNativeArc.js';
import {runTaskInline} from '../src/3d-analysis/run/tasks.js';
import {authoredArc,arcOptions} from './fixtures/sm05/authoredArc.js';
import {arcRequest,independentMoment} from './fixtures/sm05/nativeArcReference.js';
const actualWorker=()=>{const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url));return {set onmessage(fn){w.on('message',data=>fn({data}));},set onerror(fn){w.on('error',fn);},postMessage:v=>w.postMessage(v),terminate:()=>w.terminate()};};
function importArc(doc=authoredArc()){
 const input=buildSketchAnalysisInput({...doc,modelRevision:doc.savedModelRevision,designTemperature:21},'FULL_MODEL',{verticalAxis:'Z'});
 useAnalysisStore.getState().importFromSketcher(input.nodes,input.segments,{...input.settings,archivedSourceSketch:{scope:'FULL_MODEL',document:doc}});
 return useAnalysisStore.getState();
}
test('SM05 actual Sketcher handoff + Calc host + application worker with exact archive witness, no native publication',async()=>{
 const initial=importArc(),native=[initial.inputReceipt,initial.overallResult,initial.calcMethod,initial.supportLoadMethod],out=await runPtsCalcNativeArc({readState:useAnalysisStore.getState,options:arcOptions(),workerFactory:actualWorker});
 assert.equal(out.status,'CALCULATED',JSON.stringify(out.diagnostics));assert.equal(out.engineeringQualified,false);
 assert.equal(out.receipt.scopeBinding,'HOST_CHECKED_AUTHORED_NATIVE_ARC');assert.match(out.receipt.archiveSha256,/^[0-9a-f]{64}$/);
 assert.deepEqual(out.receipt.portIds,['A','B']);assert.deepEqual(out.receipt.portCoordinatesMm,[[0,0,0],[1000,1000,0]]);
 const ref=independentMoment(arcRequest());
 out.physical.tipDisplacement.forEach((v,i)=>assert.ok(Math.abs(v-ref.motion[i])<1e-8));
 const live=useAnalysisStore.getState();assert.deepEqual([live.inputReceipt,live.overallResult,live.calcMethod,live.supportLoadMethod],native);
});
test('SM05 host holds exact identity and unsupported geometry without running worker',async()=>{
 const live=importArc();
 const variants=[
  {...live,archivedSourceSketch:null},
  {...live,sourceArchiveRequired:true},
  {...live,sourceCustodyWitness:{scope:'FULL_MODEL'}},
  {...live,sketcherOutOfDate:true},
  {...live,verticalAxis:'Y'},
  {...live,nodes:{...live.nodes,B:{...live.nodes.B,pos:[1000,1001,0]}}},
  {...live,segments:[{...live.segments[0],id:'different'}]},
  {...live,segments:[{...live.segments[0],compType:'TEE'}]},
  {...live,segments:[{...live.segments[0],rigid:true}]},
  {...live,segments:[{...live.segments[0],componentWeight_kg:12}]},
  {...live,segments:[{...live.segments[0],rawProperties:{type:'ELBOW'}}]},
  {...live,archivedSourceSketch:{...live.archivedSourceSketch,scope:'CONNECTED_SELECTION'}}
 ];
 for(const s of variants){let called=false;const out=await runPtsCalcNativeArc({readState:()=>s,options:arcOptions(),run:()=>{called=true;throw Error('must not execute');}});assert.equal(out.status,'NOT_QUALIFIED',JSON.stringify(out));assert.equal(out.physical,null);assert.equal(called,false);}
 const out=await runPtsCalcNativeArc({readState:()=>live,options:{...arcOptions(),reviewed:false},run:()=>{throw Error('must not execute');}});assert.equal(out.status,'NOT_QUALIFIED');
});
test('SM05 independently checks full authored archive even if ordinary snapshot excludes it',async()=>{
 let live=importArc();const out=await runPtsCalcNativeArc({readState:()=>live,options:arcOptions(),run:async (task,input)=>{const result=await runTaskInline(task,input);live={...live,archivedSourceSketch:{...live.archivedSourceSketch,document:{...live.archivedSourceSketch.document,workingElevation:123}}};return result;}});
 assert.equal(out.status,'STALE');assert.equal(out.physical,null);
});
for(const [format,path] of [['uxml','./fixtures/uxml/editor-wt01-c2.uxml'],['staged','../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json']])test('SM05 real unresolved source custody never reaches worker: '+format,async()=>{
 const source=prepareSourceImport(format,readFileSync(new URL(path,import.meta.url),'utf8'),{verticalAxis:'Z'});
 const inp=buildSketchAnalysisInput(source);
 useAnalysisStore.getState().importFromSketcher(inp.nodes,inp.segments,{...inp.settings,deferRun:true});
 const out=await runPtsCalcNativeArc({readState:useAnalysisStore.getState,options:arcOptions(),run:()=>{throw Error('must not execute');}});
 assert.equal(out.status,'NOT_QUALIFIED');assert.equal(out.physical,null);assert.ok(out.diagnostics.some(d=>/source-independent|S-05/.test(d.message)));
});

test('SM05 exact worker hash prevents wrong request publication',async()=>{
 const live=importArc();const out=await runPtsCalcNativeArc({readState:()=>live,options:arcOptions(),run:async(task,input)=>{input.input.settings.pressure.internalMPa=4;return runTaskInline(task,input);}});
 assert.equal(out.status,'NOT_QUALIFIED');assert.equal(out.physical,null);
});
