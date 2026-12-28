import test from 'node:test';import assert from 'node:assert/strict';
import {weightHangerBenchmarkEnvelope,syntheticReport} from './fixtures/uxml/cii14-native-wh-benchmark-control.mjs';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {previewCii14HangerDesign,commitCii14HangerDesign} from '../src/sketcher/adapters/cii14HangerDesignReview.js';
import {previewCii14WeightHangerCase,commitCii14WeightHangerCase} from '../src/sketcher/adapters/cii14WeightHangerCaseReview.js';
import {previewCii14WeightHangerBenchmark,runCii14WeightHangerBenchmark} from '../src/sketcher/adapters/cii14WeightHangerBenchmark.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
const opts={confirmed:true,rigidInsulationFactor:1.75,loopToleranceMm:.001};
async function model(){const raw=await weightHangerBenchmarkEnvelope();let s={...prepareSourceImport('uxml',raw),interactionMode:'edit',history:{past:[],future:[]},modelRevision:2,interactionEpoch:1};const h=await previewCii14HangerDesign(s,syntheticReport,true);assert.ok(h.ok,h.reason);s={...s,...commitCii14HangerDesign(s,h)};const w=await previewCii14WeightHangerCase(s,true);assert.ok(w.ok,w.reason);return {...s,...commitCii14WeightHangerCase(s,w)};}
test('EF24 actual source-envelope cantilever reference computes independent W+H mass and signed root wrench; source remains held',async()=>{
 const s=await model(),p=await previewCii14WeightHangerBenchmark(s,opts);assert.ok(p.ok,p.reason);const r=await runCii14WeightHangerBenchmark(s,p);assert.equal(r.status,'REFERENCE_CALCULATED',r.message);const L=Math.hypot(99.8,.499),mass=(Math.PI*6*(114.3-6)*7800+Math.PI/4*(114.3-12)**2*999+Math.PI*20*(114.3+20)*140)*L*1e-9;
 assert.ok(Math.abs(r.massKg-mass)<1e-10);assert.ok(Math.abs(r.netReactionZ-(mass*9.80665-87.5))<1e-7);const root=Object.values(r.physical.nodeResults).find(x=>Math.abs(x.reaction[2])>1);assert.ok(Math.abs(root.reaction[4]-(87.5-mass*9.80665/2)*99.8)<1e-5);assert.equal(r.engineeringQualified,false);assert.ok(buildSketchAnalysisInput(s).settings.sourceCriticalHolds.length);
});
test('EF24 reference refuses missing explicit basis, edited geometry, stale preview, and receipt tamper',async()=>{
 const s=await model();assert.equal((await previewCii14WeightHangerBenchmark(s,{...opts,confirmed:false})).ok,false);assert.equal((await previewCii14WeightHangerBenchmark(s,{...opts,loopToleranceMm:1})).ok,false);const p=await previewCii14WeightHangerBenchmark(s,opts);assert.ok(p.ok,p.reason);assert.equal((await runCii14WeightHangerBenchmark({...s,modelRevision:3},p)).status,'NOT_QUALIFIED');
 const id=Object.keys(s.nodes)[0],moved={...s,nodes:{...s.nodes,[id]:{...s.nodes[id],pos:[1,1,1]}}};assert.equal((await previewCii14WeightHangerBenchmark(moved,opts)).ok,false);
 const r=s.sourceModel.cii14GeometryReview.weightHangerCaseReview,changed={...s,sourceModel:{...s.sourceModel,cii14GeometryReview:{...s.sourceModel.cii14GeometryReview,weightHangerCaseReview:{...r,gravityMmS2:[0,0,-1]}}}};assert.equal((await previewCii14WeightHangerBenchmark(changed,opts)).ok,false);
});
test('EF24 saved reviewed native project round-trips exact reference input and outcome',async()=>{
 const s=await model(),{makeNativeSketch,validateNativeSketch}=await import('../src/sketcher/adapters/nativeSketchFile.js');const bytes=JSON.stringify(makeNativeSketch(s,undefined)),doc=JSON.parse(bytes);validateNativeSketch(doc);assert.equal(doc.sourceModel.rawText,s.sourceModel.rawText);
 const reopened={...s,...doc},a=await previewCii14WeightHangerBenchmark(s,opts),b=await previewCii14WeightHangerBenchmark(reopened,opts);assert.ok(a.ok&&b.ok);assert.equal(a.inputSha256,b.inputSha256);assert.equal(JSON.stringify(makeNativeSketch(reopened,undefined)),bytes);assert.deepEqual(await runCii14WeightHangerBenchmark(s,a),await runCii14WeightHangerBenchmark(reopened,b));
});
