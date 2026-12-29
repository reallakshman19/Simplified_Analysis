import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {scanBulkFix,previewBulkFix,commitBulkFix,bulkFixCurrent} from '../src/sketcher/commands/reviewedBulkFix.js';
import {swapGraphPatch} from '../src/sketcher/commands/graphPatchHistory.js';
import {connectedGroups} from '../src/sketcher/topology/validateSketchTopology.js';
const state=s=>({...s,interactionMode:'edit',modelRevision:4,interactionEpoch:2,sourceModel:s.sourceModel??null,history:{past:[],future:[]},selectedItems:{nodes:[],segments:[]}});
const n=x=>({pos:[x,0,0],type:'free'}),p=(id,a,b,extras={})=>({id,startNode:a,endNode:b,properties:{type:'PIPE',bore:100,od_mm:114.3,...extras}});
const authored=()=>state({nodes:{A:n(0),B:n(1000),C:n(1001),D:n(2000)},segments:[p('P','A','B'),p('Q','C','D')]});
test('source process candidates, explicit zero preserved, locked row refusal, exact selected diff and Undo',()=>{
 const s=authored();s.segments=[p('P','A','B',{sourceProcess:{temperature_C:100,pressure_MPa:1.5},operating:{designPressure_barg:0}}),p('Q','C','D',{sourceProcess:{temperature_C:200,pressure_MPa:2},manualLock:true})];
 const before=structuredClone(s),scan=scanBulkFix(s,{kind:'process'},'Z');assert.deepEqual(scan.rows.map(r=>[r.id,r.eligible]),[['P',true],['Q',false]]);
 assert.equal(previewBulkFix(s,scan,['Q'],'Z').ok,false);const preview=previewBulkFix(s,scan,['P'],'Z');assert.ok(preview.ok,preview.message);
 assert.deepEqual(preview.changes,[{id:'P',field:'temperature_C',before:null,after:100}]);assert.deepEqual(s,before);
 const tx=commitBulkFix(s,preview,'Z');assert.ok(tx);assert.equal(tx.segments[0].properties.operating.designPressure_barg,0);assert.equal(tx.history.past.length,1);assert.deepEqual(swapGraphPatch(tx.nodes,tx.segments,tx.history.past[0]).segments,s.segments);
 for(const changed of [{...s,interactionMode:'view'},{...s,interactionEpoch:3},{...s,modelRevision:5},{...s,segments:[...s.segments]},{...s,sourceModel:{}}]){assert.equal(bulkFixCurrent(changed,scan,'Z'),false);assert.equal(commitBulkFix(changed,preview,'Z'),null);}
 assert.equal(commitBulkFix(s,preview,'Y'),null);
});
test('exact catalogue schedule includes actual wall diff; no direct wall assumption or source section edit',()=>{
 const s=authored();s.segments[1].properties.sourceBranchId='source';const scan=scanBulkFix(s,{kind:'sections',schedule:'STD'},'Z');
 assert.deepEqual(scan.rows.map(r=>[r.id,r.eligible]),[['P',true],['Q',false]]);
 const p=previewBulkFix(s,scan,['P'],'Z');assert.ok(p.ok,p.message);assert.ok(p.changes.some(c=>c.field==='wall_mm'&&c.before===null&&c.after>0));
 assert.ok(commitBulkFix(s,p,'Z'));assert.equal(scanBulkFix(s,{kind:'sections',schedule:'BOGUS'},'Z').rows.some(r=>r.eligible),false);
});
test('authored topology selected repair exact node remap and source-owned refusal; one native undo snapshot',()=>{
 const s=authored(),scan=scanBulkFix(s,{kind:'topology',toleranceMm:1},'Z');assert.equal(scan.rows.filter(r=>r.eligible).length,1);const id=scan.rows[0].id;
 const p=previewBulkFix(s,scan,[id],'Z');assert.ok(p.ok,p.message);assert.deepEqual(p.changes.at(-1),{id:null,field:'connected groups',before:2,after:1});
 const tx=commitBulkFix(s,p,'Z');assert.ok(tx);assert.equal(connectedGroups(tx.nodes,tx.segments).length,1);assert.equal(tx.history.past.length,1);assert.deepEqual(tx.history.past[0].nodes,s.nodes);assert.deepEqual(tx.history.past[0].segments,s.segments);
 const source={...s,sourceModel:{records:[]}};assert.equal(scanBulkFix(source,{kind:'topology',toleranceMm:7},'Z').rows.length,0);
 assert.equal(scanBulkFix(s,{kind:'topology',toleranceMm:8},'Z').rows.length,0);
});
test('actual UXML support station selected whole compound; native projection diff, immutable raw and separate Undo',()=>{
 const s=state(prepareSourceImport('uxml',readFileSync(new URL('./fixtures/uxml/lfea-bm1-drawing.uxml',import.meta.url),'utf8')));
 const scan=scanBulkFix(s,{kind:'supports'},'Z'),compound=scan.rows.find(r=>r.eligible&&r.keys.length===2),single=scan.rows.find(r=>r.eligible&&r.keys.length===1);
 assert.ok(compound);assert.ok(single);
 const before=structuredClone(s.sourceModel.records),p=previewBulkFix(s,scan,[compound.id,single.id],'Z');assert.ok(p.ok,p.message);
 assert.equal(p.changes.filter(c=>c.field==='source decision').length,3);assert.ok(p.changes.some(c=>c.field==='transfer projection · restraint'));assert.deepEqual(s.sourceModel.records,before);
 const tx=commitBulkFix(s,p,'Z');assert.ok(tx);assert.deepEqual(tx.sourceModel.records,before);assert.equal(tx.history.past.length,1);assert.deepEqual(tx.history.past[0].sourceModel,s.sourceModel);
 assert.equal(previewBulkFix(s,scan,[compound.keys[0]],'Z').ok,false);
});
