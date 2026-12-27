import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {Worker} from 'node:worker_threads';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';
import {lastBackgroundRun,lastCodeStressRun} from '../src/3d-analysis/store/runAnalysis.js';import {authoredMechanicsHolds} from '../src/3d-analysis/store/authoredMechanicsHold.js';
import {preparePtsNativeProjectCases,runPtsNativeProjectCases} from '../src/3d-analysis/run/ptsNativeProjectCases.js';import {runNativeGuideWorker} from '../src/3d-analysis/run/ptsNativeGuideCases.js';
const base='tests/fixtures/uxml/pts-sample-loop/',raw=fs.readFileSync(base+'native-project.uxml','utf8'),ref=JSON.parse(fs.readFileSync(base+'source-oracle.json','utf8')),options={confirmed:true};
const near=(a,b,abs)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=Math.max(abs,1e-7*Math.abs(b)),a+' != '+b);
const worker=()=>{const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'}),p={postMessage:x=>w.postMessage(x),terminate:()=>w.terminate()};w.on('message',data=>p.onmessage?.({data}));w.on('error',e=>p.onerror?.(e));return p;};
async function setup(text=raw){assert.ok(useSketchStore.getState().applySourceImport(prepareSourceImport('uxml',text)));assert.ok(pushSketchToCalc());await lastBackgroundRun();await lastCodeStressRun();return useAnalysisStore.getState();}
test('actual lossless Sample Loop import through native Calc worker: 216 signed original-node values, known mass and unknown load custody match source',async()=>{
 const state=await setup(),p=preparePtsNativeProjectCases(state,options);assert.equal(p.status,'READY',p.message);
 const r=await runPtsNativeProjectCases({readState:useAnalysisStore.getState,options,workerFactory:worker});assert.equal(r.status,'PARTIAL_KNOWN_LOADS',r.message);assert.equal(r.engineeringQualified,false);assert.equal(r.receipt.engine.repo,'reallakshman19/PipeComponentData');assert.equal(r.receipt.sourceSha256,ref.nativeProjectSha256);
 let comparisons=0;
 for(const c of r.result.cases){const o=ref.originalCases[c.id];assert.equal(c.status,'PARTIAL');near(c.knownMassKg,o.massKg,1e-7);assert.equal(c.members.filter(m=>m.knownDryKg===null).length,3);assert.ok(c.members.every(m=>!m.insulationKnown));
  for(const [id,n] of Object.entries(o.nodes)){const got=c.nodes[id];n.displacement.forEach((v,i)=>{near(got.displacement[i],v,i<3?1e-7:1e-8);comparisons++;});n.reaction.forEach((v,i)=>{near(got.reaction[i],v,i<3?1e-5:.01);comparisons++;});}
 }
 assert.equal(comparisons,216);assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);assert.equal(useAnalysisStore.getState().supportLoads,null);assert.equal(useAnalysisStore.getState().overallResult,null);
});
test('partial project comparison refuses wrong exchange, extra source hold, changed input or support, stale/cancel/corrupt worker',async()=>{
 const s=await setup();
 for(const [state,o] of [[s,{confirmed:false}],[{...s,verticalAxis:'Y'},options],[{...s,sourceCriticalHolds:['Other HOLD']},options],[{...s,nodes:{...s.nodes,N5:{...s.nodes.N5,restraint:{x:false}}}},options],[{...s,segments:s.segments.map((v,i)=>i?v:{...v,fluidDensity_kg_m3:500})},options],[{...s,archivedSourceSketch:null},options]])assert.equal(preparePtsNativeProjectCases(state,o).status,'NOT_QUALIFIED');
 const bad=await runPtsNativeProjectCases({readState:()=>s,options,run:async req=>({...await runNativeGuideWorker(req),inputSha256:'bad'})});assert.equal(bad.status,'NOT_QUALIFIED');assert.equal(bad.result,null);
 let current=s;const stale=await runPtsNativeProjectCases({readState:()=>current,options,run:async req=>{const r=await runNativeGuideWorker(req);current={...s,analysisRevision:s.analysisRevision+1};return r;}});assert.equal(stale.status,'STALE');assert.equal(stale.result,null);
 const c=new AbortController();c.abort();const cancelled=await runPtsNativeProjectCases({readState:()=>s,options,signal:c.signal});assert.equal(cancelled.status,'CANCELLED');assert.equal(cancelled.result,null);
 assert.equal(preparePtsNativeProjectCases(await setup(fs.readFileSync(base+'ordinary-exchange.uxml','utf8')),options).status,'NOT_QUALIFIED');
});
