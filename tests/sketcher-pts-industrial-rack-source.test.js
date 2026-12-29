import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {gunzipSync} from 'node:zlib';import {Worker} from 'node:worker_threads';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';import {useSketchStore} from '../src/sketcher/SketcherStore.js';import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';import {lastBackgroundRun,lastCodeStressRun} from '../src/3d-analysis/store/runAnalysis.js';import {authoredMechanicsHolds} from '../src/3d-analysis/store/authoredMechanicsHold.js';import {prepareIndustrialRackSource,runIndustrialRackSource} from '../src/3d-analysis/run/ptsIndustrialRackSourceHost.js';import {runInWorker} from '../src/3d-analysis/run/runInWorker.js';import {fromUxmlXml} from '../src/core/pcd/pcdApi.js';import {readPtsNativeProject} from '../src/core/geometry/adapters/uxmlPtsNativeProject.js';
import oracle from '../src/3d-analysis/run/fixtures/ptsRackSourceCustody.js';
const data=JSON.parse(fs.readFileSync('tests/fixtures/pts-iso3d/rack/source-uxml-gzip-base64.json','utf8')),raw=count=>gunzipSync(Buffer.from(data[count],'base64')).toString('utf8'),worker=()=>{const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'}),p={postMessage:x=>w.postMessage(x),terminate:()=>w.terminate()};w.on('message',data=>p.onmessage?.({data}));w.on('error',e=>p.onerror?.(e));return p;};
test('actual original N48/N96 UXML source legacy ideal-normal finite tangential friction support and anchor import; current full live Calc archive opt-in worker',async()=>{
 for(const count of [48,96]){
  const xml=raw(count),p=prepareSourceImport('uxml',xml);assert.equal(Object.keys(p.nodes).length,count+1);assert.equal(p.segments.length,count);assert.equal(p.sourceModel.sourceSupports.length,count/6+1);
  for(const r of p.sourceModel.sourceSupports.filter(x=>x.restraint==='FREE')){assert.equal(r.contacts[0].frictionCoefficient,.3);assert.equal(r.contacts[0].tangentialStiffnessNPerMm,1000);assert.equal(r.contacts[0].sign,1);}
  assert.ok(useSketchStore.getState().applySourceImport(p));assert.ok(pushSketchToCalc());await lastBackgroundRun();await lastCodeStressRun();
  const readState=useAnalysisStore.getState,s=readState(),preview=await prepareIndustrialRackSource(s);assert.equal(preview.status,'READY',preview.message);assert.equal(preview.sourceSha256,oracle.models[count].sourceSha256);assert.equal(preview.contacts,count/6);assert.ok(authoredMechanicsHolds(s).length);assert.equal(s.overallResult,null);
  const r=await runIndustrialRackSource({readState,start:'warm',workerFactory:worker});assert.equal(r.status,'MIGRATED_SOURCE_REFERENCE_VERIFIED',r.message);assert.equal(r.result.sourceCustody.sourceSha256,oracle.models[count].sourceSha256);assert.equal(r.result.source.last,'OPE');assert.equal(r.result.nativeComparison.status,'HOLD_INCOMPLETE_NATIVE_HISTORY');assert.equal(readState().overallResult,null);
  assert.equal((await prepareIndustrialRackSource({...s,nodes:{...s.nodes,N6:{...s.nodes.N6,frictionFactor:.2}}})).status,'NOT_QUALIFIED');
  assert.equal((await prepareIndustrialRackSource({...s,nodes:{...s.nodes,N6:{...s.nodes.N6,pos:[6001,0,0]}}})).status,'NOT_QUALIFIED');
  assert.equal((await prepareIndustrialRackSource({...s,segments:s.segments.map(v=>v.id==='S0'?{...v,wall_mm:7}:v)})).status,'NOT_QUALIFIED');
 }
 const readState=useAnalysisStore.getState,stale=await runIndustrialRackSource({readState,start:'warm',run:async()=>{useAnalysisStore.setState({analysisRevision:readState().analysisRevision+1});return {};}});assert.equal(stale.status,'STALE');
});
test('contradictory, missing or invalid legacy native contact law refused instead of flattened',()=>{
 const xml=raw(48),g=fromUxmlXml(xml);for(const change of [x=>x.tangentialStiffnessNPerMm=0,x=>x.frictionCoefficient=-.3,x=>x.sign=-1,x=>x.normalStiffnessNPerMm=0,x=>delete x.tangentialStiffnessNPerMm]){
  const q=structuredClone(g),a=q.anchors.find(x=>x.id==='N6'),s=q.supports.find(x=>x.supportAnchorId==='N6');change(a.meta.contacts[0]);change(s.contacts[0]);assert.throws(()=>readPtsNativeProject(q,xml));
 }
 const q=structuredClone(g);q.supports.find(x=>x.supportAnchorId==='N6').contacts[0].frictionCoefficient=.2;assert.throws(()=>readPtsNativeProject(q,xml));
});
