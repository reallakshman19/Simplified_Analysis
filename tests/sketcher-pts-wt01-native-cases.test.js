import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';import {Worker} from 'node:worker_threads';
import {fromUxmlXml} from '../src/core/pcd/pcdApi.js';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';import {useSketchStore} from '../src/sketcher/SketcherStore.js';import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';
import {lastBackgroundRun,lastCodeStressRun} from '../src/3d-analysis/store/runAnalysis.js';import {authoredMechanicsHolds} from '../src/3d-analysis/store/authoredMechanicsHold.js';
import {preparePtsWt01NativeCases,runPtsWt01NativeCases,WT01_PROVISIONAL_NATIVE_SHA} from '../src/3d-analysis/run/ptsWt01NativeCases.js';import {runNativeGuideWorker} from '../src/3d-analysis/run/ptsNativeGuideCases.js';
const base='tests/fixtures/uxml/pts-wt01-provisional/',raw=fs.readFileSync(base+'native-project.uxml','utf8'),ref=JSON.parse(fs.readFileSync(base+'source-oracle.json','utf8')),options={confirmed:true};
const near=(a,b,abs)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=Math.max(abs,1e-7*Math.abs(b)),a+' != '+b);
const worker=()=>{const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'}),p={postMessage:x=>w.postMessage(x),terminate:()=>w.terminate()};w.on('message',data=>p.onmessage?.({data}));w.on('error',e=>p.onerror?.(e));return p;};
async function setup(text=raw){assert.ok(useSketchStore.getState().applySourceImport(prepareSourceImport('uxml',text)));assert.ok(pushSketchToCalc());await lastBackgroundRun();await lastCodeStressRun();return useAnalysisStore.getState();}
test('WT01 provisional exact archived geometry and source laws; native PCD actual same-source worker 6000 signed mechanical metrics and 35 owner mass rows',async()=>{
 assert.equal(createHash('sha256').update(raw).digest('hex'),WT01_PROVISIONAL_NATIVE_SHA);assert.equal(ref.nativeSha256,WT01_PROVISIONAL_NATIVE_SHA);
 const g=fromUxmlXml(raw),state=await setup();assert.equal(Object.keys(state.nodes).length,40);assert.equal(state.segments.length,39);
 for(const x of g.anchors)assert.deepEqual(state.nodes[x.id].pos,x.point);
 for(const x of g.segments){const m=state.segments.find(s=>s.id===x.id);assert.equal(m.startNode,x.startAnchorId);assert.equal(m.endNode,x.endAnchorId);assert.equal(m.compType,x.type);assert.deepEqual(m.rawProperties.ptsNativeMember,x);}
 const p=preparePtsWt01NativeCases(state,options);assert.equal(p.status,'READY',p.message);
 const r=await runPtsWt01NativeCases({readState:useAnalysisStore.getState,options,workerFactory:worker});assert.equal(r.status,'PARTIAL_KNOWN_LOADS',r.message);assert.equal(r.receipt.engine.repo,'reallakshman19/PipeComponentData');assert.equal(r.receipt.sourceSha256,WT01_PROVISIONAL_NATIVE_SHA);assert.equal(r.engineeringQualified,false);
 let n=0,m=0;
 for(const c of r.result.cases){const o=ref.cases[c.id];assert.equal(c.status,'PARTIAL');near(c.knownMassKg,o.massKg,1e-7);assert.equal(c.members.length,35);assert.equal(c.members.filter(x=>x.dryUnknown).length,9);
  for(const [id,forces] of Object.entries(o.nodes)){const got=c.nodes[id];forces[0].forEach((v,i)=>{near(got.reaction[i],v,i<3?1e-5:.01);n++;});forces[1].forEach((v,i)=>{near(got.displacement[i],v,i<3?1e-7:1e-8);n++;});}
  assert.deepEqual(Object.keys(c.recovered).sort(),Object.keys(o.members).sort());
  for(const [id,e] of Object.entries(o.members)){const x=c.recovered[id];assert.equal(x.sourceMemberId,e[0]);e[1].forEach((v,i)=>{near(x.localEndForces[i],v,i%6<3?1e-5:.01);m++;});for(const [i,k] of ['nominalMaxEquivalentStressMPa','intensifiedMaxEquivalentStressMPa','thermalStrain','pressureStrain'].entries()){near(x[k],e[i+2],i<2?1e-6:1e-9);m++;}}
  for(const f of o.faces){const x=c.faces.find(v=>v.id===f[0]);assert.equal(x.nodeId,f[1]);assert.equal(x.mode,f[2]);near(x.normalReactionN,f[3],1e-5);near(x.clearanceMm,f[4],1e-7);}
  for(const x of o.massLedger){const y=c.members.find(m=>m.id===x[0]);assert.equal(y.dryUnknown,x[3]);near(y.knownMassKg,x[1],1e-7);near(y.knownDryKg,x[2],1e-7);near(y.fluidKg,x[4],1e-7);near(y.insulationKg,x[5],1e-7);assert.equal(y.insulationKnown,!x[6]);assert.equal(y.fluidUnknown,x[7]);}
 }
 assert.equal(n,1440);assert.equal(m,4560);assert.equal(useAnalysisStore.getState().overallResult,null);assert.equal(useAnalysisStore.getState().supportLoads,null);assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);
});
test('WT01 refuses source tampering, stale state, arbitrary project, extra holds and receipt corruption',async()=>{
 const s=await setup();for(const [state,opt] of [[s,{confirmed:false}],[{...s,verticalAxis:'Y'},options],[{...s,nodes:{...s.nodes,N34:{...s.nodes.N34,spring_N_per_mm:2001}}},options],[{...s,segments:s.segments.map((x,i)=>i?x:{...x,fluidDensity_kg_m3:999})},options],[{...s,sourceCriticalHolds:['Independent HOLD']},options]])assert.equal(preparePtsWt01NativeCases(state,opt).status,'NOT_QUALIFIED');
 const bad=await runPtsWt01NativeCases({readState:()=>s,options,run:async req=>({...await runNativeGuideWorker(req),inputSha256:'bad'})});assert.equal(bad.status,'NOT_QUALIFIED');assert.equal(bad.result,null);
 let current=s;const stale=await runPtsWt01NativeCases({readState:()=>current,options,run:async req=>{const r=await runNativeGuideWorker(req);current={...s,analysisRevision:s.analysisRevision+1};return r;}});assert.equal(stale.status,'STALE');assert.equal(stale.result,null);
 const c=new AbortController();c.abort();const cancelled=await runPtsWt01NativeCases({readState:()=>s,options,signal:c.signal});assert.equal(cancelled.status,'CANCELLED');
});
