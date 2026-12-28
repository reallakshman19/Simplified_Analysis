import test from 'node:test';import assert from 'node:assert/strict';
import {weightHangerEnvelope,syntheticReport} from './fixtures/uxml/cii14-native-weight-hanger-control.mjs';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {previewCii14HangerDesign,commitCii14HangerDesign} from '../src/sketcher/adapters/cii14HangerDesignReview.js';
import {previewCii14WeightHangerCase,commitCii14WeightHangerCase} from '../src/sketcher/adapters/cii14WeightHangerCaseReview.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
async function model(options){const raw=await weightHangerEnvelope(options);let s={...prepareSourceImport('uxml',raw),interactionMode:'edit',history:{past:[],future:[]},modelRevision:1,interactionEpoch:1};const h=await previewCii14HangerDesign(s,syntheticReport,true);assert.ok(h.ok,h.reason);return {...s,...commitCii14HangerDesign(s,h)};}
test('EF23 explicit W+H reference keeps duplicate native rows and distinct signed one-way law without conversion to zero clearance on unrelated sources',async()=>{
 const s=await model();assert.equal((await previewCii14WeightHangerCase(s,false)).ok,false);const p=await previewCii14WeightHangerCase(s,true);assert.ok(p.ok,p.reason);const r=p.receipt;
 assert.deepEqual(r.hanger.forceN,[0,0,87.5]);assert.deepEqual(r.gravityMmS2,[0,0,-9806.65]);assert.equal(r.restraints.rows.length,4);assert.equal(r.restraints.anchors.length,1);assert.equal(r.restraints.faces.length,2);assert.equal(r.restraints.duplicateCount,1);assert.deepEqual(r.restraints.faces.find(f=>!f.bilateral).normal,[0,0,1]);assert.deepEqual(r.restraints.faces.find(f=>f.bilateral).normal,[1,0,0]);assert.equal(r.restraints.rows.filter(x=>x.duplicate).length,1);
 const tx=commitCii14WeightHangerCase(s,p);assert.equal(tx.sourceModel.rawText,s.sourceModel.rawText);assert.equal(tx.history.past.at(-1).sourceModel,s.sourceModel);assert.equal(tx.nodes,undefined);assert.equal(commitCii14WeightHangerCase({...s,modelRevision:2},p),null);assert.ok(buildSketchAnalysisInput({...s,...tx}).settings.sourceCriticalHolds.length);
});
test('EF23 refuses actual positive friction and moved station rather than idealizing them',async()=>{
 const friction=await model({mu:.3});assert.equal((await previewCii14WeightHangerCase(friction,true)).ok,false);
 const s=await model(),id=Object.keys(s.nodes).find(k=>s.nodes[k].meta?.sourceNodeId==='30');const moved={...s,nodes:{...s.nodes,[id]:{...s.nodes[id],pos:[0,0,0]}}};assert.equal((await previewCii14WeightHangerCase(moved,true)).ok,false);
});
