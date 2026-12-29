import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {Worker} from 'node:worker_threads';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';import {useSketchStore} from '../src/sketcher/SketcherStore.js';import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';import {lastBackgroundRun,lastCodeStressRun} from '../src/3d-analysis/store/runAnalysis.js';
import {prepareExactSourceWeight,runExactSourceWeight} from '../src/3d-analysis/run/ptsExactSourceWeightDiagnostic.js';
const raw=fs.readFileSync('tests/fixtures/uxml/pts-exact-source-weight-control.uxml','utf8'),options={confirmGravityOnly:true,modulusMPa:200000,poisson:.3};
async function setup(text=raw){assert.ok(useSketchStore.getState().applySourceImport(prepareSourceImport('uxml',text)));assert.ok(pushSketchToCalc());await lastBackgroundRun();await lastCodeStressRun();return useAnalysisStore.getState();}
const worker=()=>{const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'}),p={postMessage:x=>w.postMessage(x),terminate:()=>w.terminate()};w.on('message',data=>p.onmessage?.({data}));w.on('error',e=>p.onerror?.(e));return p;};
test('actual source writer UXML exact original 2m cantilever, source-backed worker gravity proof',async()=>{
 const s=await setup();const p=prepareExactSourceWeight(s,options);assert.equal(p.status,'READY',p.message);assert.equal(p.anchor,'U1');assert.equal(p.memberRows.length,2);
 const r=await runExactSourceWeight({readState:useAnalysisStore.getState,options,workerFactory:worker});assert.equal(r.status,'CALCULATED',JSON.stringify(r).slice(0,1000));const A=Math.PI/4*(114.3**2-102.26**2),Ai=Math.PI/4*102.26**2,I=Math.PI/64*(114.3**4-102.26**4),kg=(7850*A+1000*Ai)*2000*1e-9,w=kg*9.80665/2000;
 const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7*Math.max(1,Math.abs(b)),a+' != '+b);const n=r.result.results.nodeResults;near(r.result.results.totalMassKg,kg);near(n.U1.reaction[2],kg*9.80665);near(n.U1.reaction[4],-kg*9.80665*1000);near(n.U3.displacement[2],-w*2000**4/(8*options.modulusMPa*I));assert.equal(r.engineeringQualified,false);assert.match(r.sourceReview.sourceSha256,/^[a-f0-9]{64}$/);assert.equal(r.sourceReview.memberRows.length,2);
});

test('source scope stays bounded: actual WT01 and modified current/archived source refuse; original source support cannot become freer',async()=>{
 const s=await setup(),changed={...s,nodes:{...s.nodes,U2:{...s.nodes.U2,pos:[1001,0,0]}}};assert.equal(prepareExactSourceWeight(changed,options).status,'NOT_QUALIFIED');
 const edited={...s,segments:s.segments.map((v,i)=>i? v:{...v,fluidDensity_kg_m3:500})};assert.equal(prepareExactSourceWeight(edited,options).status,'NOT_QUALIFIED');
 const changedLaw={...s,nodes:{...s.nodes,U1:{...s.nodes.U1,restraint:{x:false}}}};assert.equal(prepareExactSourceWeight(changedLaw,options).status,'NOT_QUALIFIED');
 assert.equal(prepareExactSourceWeight(s,{...options,confirmGravityOnly:false}).status,'NOT_QUALIFIED');
 const actual=await setup(fs.readFileSync('tests/fixtures/uxml/editor-wt01-c2.uxml','utf8'));assert.equal(prepareExactSourceWeight(actual,options).status,'NOT_QUALIFIED');
});
