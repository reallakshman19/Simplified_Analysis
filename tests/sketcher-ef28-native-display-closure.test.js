import test from 'node:test';import assert from 'node:assert/strict';
import {reconcileCii14DisplayClosure,previewCii14DisplayClosure,commitCii14DisplayClosure} from '../src/sketcher/adapters/cii14DisplayClosureReview.js';
import {weightHangerBenchmarkEnvelope} from './fixtures/uxml/cii14-native-wh-benchmark-control.mjs';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
test('EF28 signed native closed-display loop identifies physical difference without changing source',()=>{
 const native={status:'VERIFIED_ORIGINAL_BYTES',upAxis:'Y',rigids:{rows:[{element:3}]},bends:{rows:[]},geometry:{status:'NATIVE_FIELDS_REVIEWED',elements:[{element:1,line:1,from:1,to:2,deltaMm:[100,0,0]},{element:2,line:2,from:2,to:3,deltaMm:[0,0,100]},{element:3,line:3,from:3,to:1,deltaMm:[-99,0,-100]}],cycles:[{id:'c',chordElement:3,residualMm:[1,0,0],magnitudeMm:1,walk:[{element:1,sign:1},{element:2,sign:1},{element:3,sign:1}]}]}};
 const points=[{station:1,point:[0,0,0]},{station:2,point:[100,0,0]},{station:3,point:[100,-100,0]}],r=reconcileCii14DisplayClosure(native,points);
 assert.equal(r.discrepancies.length,1);assert.equal(r.discrepancies[0].classification,'PROTECTED_FITTING_DISCREPANCY');assert.deepEqual(r.discrepancies[0].correctionMm,[-1,0,0]);assert.equal(r.cycles[0].displayMagnitudeMm,0);assert.equal(r.analysisRelease,'BLOCKED');
 assert.throws(()=>reconcileCii14DisplayClosure(native,[...points,points[2]]),/ambiguous/);
});
test('EF28 original source review only, stale and changed geometry refused',async()=>{
 const raw=await weightHangerBenchmarkEnvelope(),s={...prepareSourceImport('uxml',raw),interactionMode:'edit',modelRevision:1,interactionEpoch:1,history:{past:[],future:[]}};
 const p=await previewCii14DisplayClosure(s,true);assert.ok(p.ok,p.reason);const t=commitCii14DisplayClosure(s,p);assert.ok(t);assert.equal(t.nodes,undefined);assert.equal(t.sourceModel.rawText,raw);assert.equal(t.history.past.at(-1).sourceModel,s.sourceModel);assert.equal(commitCii14DisplayClosure({...s,modelRevision:2},p),null);
 const id=Object.keys(s.nodes)[0];assert.equal((await previewCii14DisplayClosure({...s,nodes:{...s.nodes,[id]:{...s.nodes[id],pos:[1,2,3]}}},true)).ok,false);
});
test('EF28 rigid repair only moves the internal free station and transfers length onto the straight carrier',async()=>{
 const {rigidSpanAlternative}=await import('../src/sketcher/adapters/cii14RigidSpanRepair.js');
 const row={element:54,sourceLine:10,from:1,to:2,lengthMm:146.05},native={status:'VERIFIED_ORIGINAL_BYTES',rows:[],geometry:{anchors:[]},rigids:{rows:[row]},bends:{rows:[]}},stations=[{id:'a',station:1,point:[0,0,0]},{id:'b',station:2,point:[148.4,0,0]},{id:'c',station:3,point:[948.4,0,0]}],members=[{id:'r',element:54,a:'a',b:'b',type:'FLANGE'},{id:'p',element:55,a:'b',b:'c',type:'PIPE'}],args={native,row,stations,members,station:2,toleranceMm:2.36};
 const p=rigidSpanAlternative(args);assert.ok(p.ok,p.reason);assert.ok(Math.abs(p.newPoint[0]-146.05)<1e-10);assert.ok(Math.abs(p.newPipeLengthMm-802.35)<1e-10);assert.equal(rigidSpanAlternative({...args,toleranceMm:2}).ok,false);assert.equal(rigidSpanAlternative({...args,native:{...native,rows:[{node:2}]}}).ok,false);assert.equal(rigidSpanAlternative({...args,members:[...members,{id:'branch',a:'b',b:'c',type:'PIPE'}]}).ok,false);
});
