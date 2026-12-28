import test from 'node:test';import assert from 'node:assert/strict';
import {rigidEnvelope} from './fixtures/uxml/cii14-native-rigid-control.mjs';
import {verifyCii14NativeReview} from '../src/core/geometry/adapters/cii14NativeReview.js';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {previewCii14RigidWeights,commitCii14RigidWeights} from '../src/sketcher/adapters/cii14RigidWeightReview.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
test('EF22 exact native dry weight and owner survives rounded converter; preview and undo receipt cannot release mechanics',async()=>{
 const raw=await rigidEnvelope(),s={...prepareSourceImport('uxml',raw),interactionMode:'edit',history:{past:[],future:[]},modelRevision:2,interactionEpoch:1};
 const v=await verifyCii14NativeReview(raw);assert.equal(v.rigids.status,'NATIVE_FIELDS_REVIEWED',v.rigids.message);const r=v.rigids.rows[0];assert.equal(r.weightN,12.34567);assert.equal(r.element,2);assert.equal(r.typeCode,4);assert.equal(r.dryBodyMassKg,12.34567/9.80665);
 assert.equal((await previewCii14RigidWeights(s,false)).ok,false);const p=await previewCii14RigidWeights(s,true);assert.ok(p.ok,p.reason);assert.equal(p.receipt.totalWeightN,12.34567);const tx=commitCii14RigidWeights(s,p);assert.equal(tx.sourceModel.rawText,raw);assert.equal(tx.sourceModel.cii14GeometryReview.rigidWeightReview.rows.length,1);assert.equal(tx.history.past[0].sourceModel,s.sourceModel);assert.equal(tx.nodes,undefined);assert.equal(tx.segments,undefined);assert.equal(commitCii14RigidWeights({...s,modelRevision:3},p),null);
 assert.ok(buildSketchAnalysisInput({...s,...tx}).settings.sourceCriticalHolds.length);
});
test('EF22 duplicate pointer, mismatched rounded owner, and explicit zero are distinguished',async()=>{
 const duplicate=await verifyCii14NativeReview(await rigidEnvelope({duplicate:true}));assert.equal(duplicate.rigids.status,'HOLD');
 for(const options of [{converterWeight:15},{weight:0,converterWeight:0,type:0}]){
  const raw=await rigidEnvelope(options),s={...prepareSourceImport('uxml',raw),interactionMode:'edit',history:{past:[],future:[]}};
  const p=await previewCii14RigidWeights(s,true);if(options.weight===0){assert.ok(p.ok,p.reason);assert.equal(p.receipt.totalWeightN,0);assert.equal(p.receipt.rows[0].zeroWeight,true);}else assert.equal(p.ok,false);
 }
});
