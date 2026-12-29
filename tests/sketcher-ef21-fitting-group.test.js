import test from 'node:test';import assert from 'node:assert/strict';
import {fittingGraph} from './fixtures/uxml/cii14-fitting-review-control.mjs';
import {toUxmlXml} from '../src/core/pcd/pcdApi.js';import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {previewCii14FittingGroup,commitCii14FittingGroup} from '../src/sketcher/adapters/cii14FittingGroupReview.js';import {cii14FittingRows} from '../src/sketcher/adapters/cii14FittingReview.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {exactTangentFixture,farSupportFixture} from './fixtures/uxml/cii14-fitting-group-control.mjs';
test('EF21 group preview reuses exact source tangent and accounts for fully consumed straight leg in one undoable transaction',()=>{
 const raw=exactTangentFixture(),s={...prepareSourceImport('uxml',raw),interactionMode:'edit',history:{past:[],future:[]},modelRevision:7,interactionEpoch:1};
 const p=previewCii14FittingGroup(s,['SyntheticBend']);assert.equal(p.ok,true,p.reason);assert.equal(p.receipts.length,1);assert.equal(p.changes.filter(x=>x.consumed).length,1);assert.equal(p.changes.find(x=>x.consumed).id,'P2:SEG');assert.equal(p.segments.length,2);assert.equal(Object.keys(p.nodes).length,3);
 const tx=commitCii14FittingGroup(s,p);assert.equal(tx.sourceModel.rawText,raw);assert.equal(tx.history.past[0].sourceModel,s.sourceModel);assert.equal(cii14FittingRows({...s,...tx}).find(x=>x.recordId==='SyntheticBend').reviewed,true);assert.equal(commitCii14FittingGroup({...s,modelRevision:8},p),null);const a=buildSketchAnalysisInput({...s,...tx});assert.ok(a.settings.sourceCriticalHolds.length);
});
test('EF21 refuses partial stale source geometry and duplicate selected fitting IDs',()=>{
 const s={...prepareSourceImport('uxml',exactTangentFixture()),interactionMode:'edit',history:{past:[],future:[]}};
 assert.equal(previewCii14FittingGroup(s,['SyntheticBend','SyntheticBend']).ok,false);const id=Object.keys(s.nodes)[0];const changed={...s,nodes:{...s.nodes,[id]:{...s.nodes[id],pos:[1,0,0]}}};assert.equal(previewCii14FittingGroup(changed,['SyntheticBend']).ok,false);
});
test('EF21 explicit source-supported far tangent retains original support station ID and source custody',()=>{
 const raw=farSupportFixture(),s={...prepareSourceImport('uxml',raw),interactionMode:'edit',history:{past:[],future:[]}};
 const r=cii14FittingRows(s).find(x=>x.recordId==='SyntheticBend');assert.equal(r.protected,true);
 assert.equal(previewCii14FittingGroup(s,['SyntheticBend']).ok,false);
 const p=previewCii14FittingGroup(s,['SyntheticBend'],{relocateFarSupports:true});assert.equal(p.ok,true,p.reason);assert.equal(p.moved.length,1);assert.equal(p.moved[0].nodeId,r.nodeId);assert.deepEqual(p.nodes[r.nodeId].pos,[300,100,0]);assert.equal(p.nodes[r.nodeId].meta.uxmlSupportRecords[0].componentId,'CornerSupport');assert.equal(p.changes.filter(x=>x.consumed).length,1);const tx=commitCii14FittingGroup(s,p);assert.equal(tx.sourceModel.rawText,raw);
});
