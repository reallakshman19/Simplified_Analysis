import test from 'node:test';import assert from 'node:assert/strict';
import {groupProcessInventory,previewGroupProcessFill,commitGroupProcessFill} from '../src/sketcher/commands/groupProcessFill.js';
import {swapGraphPatch} from '../src/sketcher/commands/graphPatchHistory.js';
// Original pinned source gate gates/ui-iso3d-bulk-fixes.gate.test.js,
// processFixture, projected to the same target working units.
const make=(i,line,schedule,extra={},od=114.3)=>({id:'S'+i,startNode:'N'+i,endNode:'N'+(i+1),properties:{type:'PIPE',od_mm:od,wall_mm:6.02,lineId:line,schedule,...extra}});
const model=()=>({segments:[make(1,'A','40',{operating:{designPressure_barg:0}}),make(2,'A','80'),make(3,'B','40'),make(4,'','SCH 40'),make(5,'','40.0'),make(6,'','80'),make(7,'',null),make(8,'','40',{},219.1)],nodes:Object.fromEntries(Array.from({length:9},(_,i)=>['N'+(i+1),{pos:[i*1000,0,0]}])),sourceModel:null,history:{past:[],future:[]},interactionMode:'edit',modelRevision:2,interactionEpoch:1});
const request=(s,idx=0)=>({key:groupProcessInventory(s.segments).groups[idx].key,caseId:'OPE1',values:{temperature_C:100,pressure_barg:15}});
test('source gate grouping: explicit line precedes exact OD and normalized schedule; preserve zero, exact preview and Undo',()=>{
 const s=model(),before=structuredClone(s),g=groupProcessInventory(s.segments);
 assert.deepEqual(g.groups.map(x=>x.ids),[['S1','S2'],['S3'],['S4','S5'],['S6'],['S8']]);assert.deepEqual(g.ungrouped,['S7']);
 const p=previewGroupProcessFill(s,request(s));assert.ok(p.ok,p.error);assert.deepEqual(s,before);assert.equal(p.changes.length,3);assert.equal(p.skipped[0].value,0);
 const tx=commitGroupProcessFill(s,p);assert.equal(tx.segments[0].properties.operating.designPressure_barg,0);assert.equal(tx.segments[1].properties.operating.designPressure_barg,15);assert.equal(tx.segments[1].properties.operating.designTemperature_C,100);assert.deepEqual(tx.segments.slice(2),s.segments.slice(2));assert.equal(tx.history.past.length,1);assert.deepEqual(swapGraphPatch(tx.nodes,tx.segments,tx.history.past[0]).segments,s.segments);
 const fallback=previewGroupProcessFill(s,request(s,2));assert.deepEqual([...new Set(fallback.changes.map(x=>x.id))],['S4','S5']);
});
test('shared owner crossing group or manual-locked member preserved as original source, unrelated owner still fills',()=>{
 const s=model();s.segments[0].properties.sourceComponentUid='joint-owner';s.segments[3].properties.sourceComponentUid='joint-owner';const p=previewGroupProcessFill(s,request(s));assert.ok(p.ok);assert.deepEqual([...new Set(p.changes.map(x=>x.id))],['S2']);assert.match(p.skipped[0].reason,/group boundary/);const tx=commitGroupProcessFill(s,p);assert.deepEqual(tx.segments[0],s.segments[0]);assert.deepEqual(tx.segments[3],s.segments[3]);
 s.segments[1].properties.manualLocks={pressure_barg:true};const q=previewGroupProcessFill(s,request(s));assert.equal(q.ok,false);assert.ok(q.skipped.some(x=>x.id==='S2'&&/locked/.test(x.reason)));
});
test('source process retained, no partial shared-owner conflict; no covert OPE2, no stale commit',()=>{
 const s=model();s.segments[0].properties.sourceProcess={format:'UXML',temperature_C:70,pressure_MPa:0};s.segments[0].properties.sourceComponentUid='same';s.segments[1].properties.sourceComponentUid='same';const q=previewGroupProcessFill(s,request(s));assert.equal(q.ok,false);assert.match(q.skipped[0].reason,/conflict/);
 s.segments[0].properties.sourceComponentUid='a';s.segments[1].properties.sourceComponentUid='b';const p=previewGroupProcessFill(s,request(s));assert.ok(p.ok);assert.ok(p.skipped.some(x=>x.id==='S1'&&x.field==='temperature_C'&&x.value===70));const tx=commitGroupProcessFill(s,p);assert.deepEqual(tx.segments[0],s.segments[0]);assert.equal(tx.segments[1].properties.operating.designTemperature_C,100);
 for(const x of [{...s,interactionMode:'view'},{...s,segments:[...s.segments]},{...s,modelRevision:3},{...s,interactionEpoch:2},{...s,sourceModel:{}}])assert.equal(commitGroupProcessFill(x,p),null);
 for(const values of [{temperature_C:-273.15},{pressure_barg:-1},{pressure_barg:Infinity},{massKg:1},{temperature_C:''}])assert.equal(previewGroupProcessFill(s,{...request(s),values}).ok,false);
 assert.equal(previewGroupProcessFill(s,{...request(s),caseId:'OPE2'}).ok,false);
});
