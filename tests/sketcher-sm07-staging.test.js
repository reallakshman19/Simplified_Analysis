import test from 'node:test';
import assert from 'node:assert/strict';
import {engineeringIndex,visibleEngineeringRows,engineeringRangeSelection,captureEngineeringRange,previewEngineeringBatch,engineeringPreviewCurrent,commitEngineeringBatch} from '../src/sketcher/commands/engineeringTable.js';
import {supportPreviewCurrent,previewBulkSupportReview,commitBulkSupportReview} from '../src/sketcher/commands/bulkSupportReview.js';
import {swapGraphPatch} from '../src/sketcher/commands/graphPatchHistory.js';
const make=()=>({nodes:{A:{pos:[0,0,0]},B:{pos:[1000,0,0]}},segments:Array.from({length:45},(_,i)=>({id:'P'+(i+1),startNode:'A',endNode:'B',properties:{type:'PIPE',lineId:'L',operating:i===0?{designPressure_barg:0}:{}}})),interactionMode:'edit',modelRevision:1,interactionEpoch:2,history:{past:[],future:[]}});
const req=(ids,values={pressure_barg:8},mode='fill')=>({ids,values,mode,source:'manual'});
test('range follows visible order across pages, preserves hidden checked rows and supports unchecking',()=>{
 const s=make(),i=engineeringIndex(s),all=visibleEngineeringRows(i);
 const x=engineeringRangeSelection(all,['P45'],'P17','P23',true,true);
 assert.deepEqual(x,['P45','P17','P18','P19','P20','P21','P22','P23']);
 assert.deepEqual(engineeringRangeSelection(all,x,'P19','P23',false,true),['P45','P17','P18']);
 const filtered=visibleEngineeringRows(i,{query:'P2'});
 assert.deepEqual(engineeringRangeSelection(filtered,['P45'],'P17','P21',true,true),['P45','P21']);
});
test('structured issue identity is exact; blocked batch has no partial changes; duplicate model IDs refuse',()=>{
 const s=make();s.segments[1].properties.manualLocks={pressure_barg:true};
 const before=structuredClone(s),p=previewEngineeringBatch(s,req(['P1','P2','P3'],{pressure_barg:8,temperature_C:-274},'overwrite'));
 assert.equal(p.ok,false);assert.deepEqual(p.issues.map(i=>[i.id,i.field]),[['P1','temperature_C'],['P2','pressure_barg'],['P2','temperature_C'],['P3','temperature_C']]);
 assert.deepEqual(s,before);assert.equal(commitEngineeringBatch(s,p),null);
 const duplicate={...s,segments:[...s.segments,s.segments[0]]};assert.equal(previewEngineeringBatch(duplicate,req(['P1'])).ok,false);
});
test('cancel is nonmutation, full batch ledger retains zero, replay stale guards and one graph inverse',()=>{
 const s=make(),before=structuredClone(s),p=previewEngineeringBatch(s,req(s.segments.map(m=>m.id)));
 assert.ok(p.ok);assert.equal(p.changes.length,44);assert.equal(p.skipped[0].value,0);assert.deepEqual(s,before);
 assert.equal(engineeringPreviewCurrent(s,p),true);
 for(const changed of [{...s,interactionEpoch:3},{...s,modelRevision:2},{...s,sourceModel:{}},{...s,segments:[...s.segments]},{...s,interactionMode:'view'}]){
  assert.equal(engineeringPreviewCurrent(changed,p),false);assert.equal(commitEngineeringBatch(changed,p),null);
 }
 assert.equal(commitEngineeringBatch(s,null),null);const t=commitEngineeringBatch(s,p);assert.equal(t.history.past.length,1);
 assert.deepEqual(swapGraphPatch(t.nodes,t.segments,t.history.past[0]).segments,before.segments);
});
test('support issue keeps exact row key, no guessed member or transaction; source reviews must remain separate',()=>{
 const s=make();s.sourceModel={records:[]};const p=previewBulkSupportReview(s,['["missing-source",0]'],'leave','Z');
 assert.equal(p.ok,false);assert.deepEqual(p.issues.map(x=>[x.id,x.field]),[['["missing-source",0]','source support law']]);
 assert.equal(supportPreviewCurrent(s,p,'Z'),false);assert.equal(commitBulkSupportReview(s,p,'Z'),null);
 assert.equal(commitBulkSupportReview(s,null,'Z'),null);
});

test('deferred React selection updater captures the old anchor, not its later ref value',()=>{
 const visible=visibleEngineeringRows(engineeringIndex(make())),anchor={current:'P1'};
 // Old implementation read the ref after React scheduled the updater; reproduce
 // that exact loss of the intermediate checked row without a browser.
 const old=checked=>engineeringRangeSelection(visible,checked,anchor.current,'P3',true,true);
 anchor.current='P3';assert.deepEqual(old(['P1']),['P1','P3']);
 anchor.current='P1';const update=captureEngineeringRange(visible,anchor,'P3',true,true);
 assert.equal(anchor.current,'P3');assert.deepEqual(update(['P1']),['P1','P2','P3']);
 const remove=captureEngineeringRange(visible,anchor,'P1',false,true);
 assert.equal(anchor.current,'P1');assert.deepEqual(remove(['P1','P2','P3','P45']),['P45']);
});
