import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {Worker} from 'node:worker_threads';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {fromUxmlXml,toUxmlXml} from '../src/core/pcd/pcdApi.js';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';
import {lastBackgroundRun,lastCodeStressRun} from '../src/3d-analysis/store/runAnalysis.js';import {authoredMechanicsHolds} from '../src/3d-analysis/store/authoredMechanicsHold.js';
import {preparePtsNativeGuideCases,runPtsNativeGuideCases,runNativeGuideWorker} from '../src/3d-analysis/run/ptsNativeGuideCases.js';
const stem='tests/fixtures/uxml/source-contact-reference/pts-exact-rest-guide-clearance',raw=fs.readFileSync(stem+'.uxml','utf8'),oracle=JSON.parse(fs.readFileSync(stem+'-source-oracle.json','utf8'));
const options={confirmed:true,lateralG:1},near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(b)),a+' != '+b);
const worker=()=>{const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'}),p={postMessage:x=>w.postMessage(x),terminate:()=>w.terminate()};w.on('message',data=>p.onmessage?.({data}));w.on('error',e=>p.onerror?.(e));return p;};
async function setup(text=raw){assert.ok(useSketchStore.getState().applySourceImport(prepareSourceImport('uxml',text)));assert.ok(pushSketchToCalc());await lastBackgroundRun();await lastCodeStressRun();return useAnalysisStore.getState();}
test('actual import and native PCD case worker reproduces source signed SUS, OPE and ±g node wrenches and all three independent faces',async()=>{
 const s=await setup(),p=preparePtsNativeGuideCases(s,options);assert.equal(p.status,'READY',p.message);
 const r=await runPtsNativeGuideCases({readState:useAnalysisStore.getState,options,workerFactory:worker});assert.equal(r.status,'CALCULATED',r.message);assert.equal(r.engineeringQualified,false);assert.equal(r.receipt.engine.repo,'reallakshman19/PipeComponentData');
 assert.deepEqual(r.result.cases.map(c=>c.id),['SUS','OPE','OCC_NEG','OCC_POS']);
 const D=114.3,d=102.26,L=4000,E=oracle[0].modulus,I=Math.PI/64*(D**4-d**4),A=Math.PI/4*(D**2-d**2),Ai=Math.PI/4*d**2,W=(7850*A+1000*Ai)*L*1e-9*9.80665,R=3*W/8,side=R-3*3*E*I/L**3;
 for(const c of r.result.cases){
  const a=c.id==='OCC_NEG'?-1:c.id==='OCC_POS'?1:0,ref=oracle.find(v=>Math.sign(v.a)===a);assert.equal(c.caseStatus,'PARTIAL');
  for(const [id,n] of Object.entries(ref.results)){const got=c.nodes['U'+id.slice(1)];n.displacement.forEach((v,i)=>near(got.displacement[i],v));n.reaction.forEach((v,i)=>near(got.reaction[i],v));}
  c.faces.forEach((f,i)=>{const o=ref.results.N3.contacts[i];assert.equal(f.mode,o.mode);near(f.clearanceMm,o.clearanceMm);near(f.normalReactionN,o.normalReactionN);});
  near(c.nodes.U3.reaction[2],R);near(c.nodes.U3.reaction[1],-a*side);near(c.nodes.U3.displacement[1],a*3);near(c.massKg,W/9.80665);
 }
 assert.ok(authoredMechanicsHolds(useAnalysisStore.getState()).length);assert.equal(useAnalysisStore.getState().supportLoads,null);assert.equal(useAnalysisStore.getState().overallResult,null);
});
test('scope rejects missing consent, excessive g, altered native source and unsupported original laws; native HOLD is not overridden',async()=>{
 const s=await setup();for(const [state,o] of [[s,{...options,confirmed:false}],[s,{...options,lateralG:2}],[{...s,verticalAxis:'Y'},options],[{...s,nodes:{...s.nodes,U3:{...s.nodes.U3,frictionFactor:.1}}},options],[{...s,nodes:{...s.nodes,U3:{...s.nodes.U3,pos:[4001,0,0]}}},options],[{...s,segments:s.segments.map((v,i)=>i?v:{...v,fluidDensity_kg_m3:500})},options],[{...s,sourceCriticalHolds:['Additional source HOLD']},options],[{...s,archivedSourceSketch:null},options]])assert.equal(preparePtsNativeGuideCases(state,o).status,'NOT_QUALIFIED');
 const g=fromUxmlXml(raw);const rr=g.supports.find(r=>r.componentId==='SUP_N3');rr.restraint.frictionCoefficient=.1;const altered=await setup(toUxmlXml(g));assert.equal(preparePtsNativeGuideCases(altered,options).status,'NOT_QUALIFIED');
 const wt=await setup(fs.readFileSync('tests/fixtures/uxml/editor-wt01-c2.uxml','utf8'));assert.equal(preparePtsNativeGuideCases(wt,options).status,'NOT_QUALIFIED');
});
test('stale, cancellation and mismatched worker receipt withhold all results',async()=>{
 const s=await setup(),bad=await runPtsNativeGuideCases({readState:()=>s,options,run:async req=>({...await runNativeGuideWorker(req),inputSha256:'bad'})});assert.equal(bad.status,'NOT_QUALIFIED');assert.equal(bad.result,null);
 let current=s;const stale=await runPtsNativeGuideCases({readState:()=>current,options,run:async req=>{const r=await runNativeGuideWorker(req);current={...s,analysisRevision:s.analysisRevision+1};return r;}});assert.equal(stale.status,'STALE');assert.equal(stale.result,null);
 const c=new AbortController();c.abort();const cancelled=await runPtsNativeGuideCases({readState:()=>s,options,signal:c.signal});assert.equal(cancelled.status,'CANCELLED');assert.equal(cancelled.result,null);
});
