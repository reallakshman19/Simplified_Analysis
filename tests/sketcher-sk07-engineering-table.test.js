import test from 'node:test';import assert from 'node:assert/strict';
import {engineeringRows,previewEngineeringBatch,commitEngineeringBatch} from '../src/sketcher/commands/engineeringTable.js';
import {swapGraphPatch} from '../src/sketcher/commands/graphPatchHistory.js';import {analysisProperties} from '../src/sketcher/adapters/analysisProperties.js';
const n=x=>({pos:[x,0,0],type:'free'}),p=(id,a,b,extra={})=>({id,startNode:a,endNode:b,properties:{type:'PIPE',bore:100,od_mm:114.3,lineId:'L1',...extra}});
const model=()=>({nodes:{A:n(0),B:n(100),C:n(200)},segments:[p('P','A','B',{operating:{designPressure_barg:0}}),p('Q','B','C')],interactionMode:'edit',modelRevision:4,interactionEpoch:2,history:{past:[],future:[]}});
const req=(values,mode='overwrite',ids=['P','Q'])=>({ids,values,source:'manual',mode});
test('stable members, lines, nodes and current support projections; exact physical length',()=>{
 const s=model(),rows=engineeringRows(s);assert.deepEqual(rows.map(r=>r.id),['P','Q']);assert.equal(rows[0].length.materialLengthMm,100);assert.equal(rows[0].fields.pressure_barg,0);assert.deepEqual(engineeringRows(s,'lines')[0].members,['P','Q']);assert.equal(engineeringRows(s,'nodes').length,3);assert.equal(engineeringRows(s,'supports').length,0);
});
test('stage multiple line properties, zero preserved in fill, atomic undo exact',()=>{
 const s=model(),before=JSON.stringify(s),r=previewEngineeringBatch(s,req({pressure_barg:10,temperature_C:120,insulation_mm:0},'fill'));assert.ok(r.ok);assert.equal(r.skipped.length,1);assert.equal(r.changes.length,5);assert.equal(JSON.stringify(s),before);
 const t=commitEngineeringBatch(s,r);assert.equal(t.history.past.length,1);assert.equal(analysisProperties(t.segments[0].properties).designPressure_barg,0);assert.equal(analysisProperties(t.segments[1].properties).designPressure_barg,10);assert.equal(analysisProperties(t.segments[0].properties).insulationThickness_mm,0);assert.equal(t.segments[1].properties.engineeringTableProvenance.pressure_barg.pressureBasis,'gauge');
 const u=swapGraphPatch(t.nodes,t.segments,t.history.past[0]);assert.deepEqual(u.nodes,s.nodes);assert.deepEqual(u.segments,s.segments);
});
test('invalid all-or-none batch: missing, duplicate, lock, blank, negative, nonfinite and view',()=>{
 const s=model();
 for(const r of [req({pressure_barg:' ' }),req({temperature_C:-274}),req({fluidDensity_kg_m3:-1}),req({pressure_barg:'NaN'}),req({pressure_barg:-2}),req({bogus:1}),req({pressure_barg:1},'overwrite',['P','missing']),req({pressure_barg:1},'overwrite',['P','P'])])assert.equal(previewEngineeringBatch(s,r).ok,false,JSON.stringify(r));
 const locked={...s,segments:[s.segments[0],p('Q','B','C',{manualLock:true})]};assert.equal(previewEngineeringBatch(locked,req({pressure_barg:1})).ok,false);
 assert.equal(previewEngineeringBatch({...s,interactionMode:'view'},req({pressure_barg:1})).ok,false);
 const r=previewEngineeringBatch(s,req({pressure_barg:1}));assert.equal(commitEngineeringBatch({...s,modelRevision:5},r),null);assert.equal(commitEngineeringBatch({...s,interactionEpoch:3},r),null);
});
test('source file process read-only identity; explicit gauge conversion preserves zero and existing temperature',()=>{
 const s=model();s.segments[0].properties.sourceProcess={temperature_C:100,pressure_MPa:1.5};s.segments[1].properties.sourceProcess={temperature_C:200,pressure_MPa:2};s.sourceModel={records:[{id:'R',raw:{temperature:200}}]};s.segments[0].properties.sourceBranchId='B';
 const r=previewEngineeringBatch(s,{ids:['P','Q'],source:'file',mode:'fill'});assert.ok(r.ok);const t=commitEngineeringBatch(s,r);assert.equal(analysisProperties(t.segments[0].properties).designPressure_barg,0);assert.equal(analysisProperties(t.segments[1].properties).designPressure_barg,20);assert.deepEqual(t.segments[0].properties.sourceProcess,s.segments[0].properties.sourceProcess);assert.equal(t.segments[1].properties.engineeringTableProvenance.pressure_barg.basis,'EXPLICIT_SOURCE_PROCESS');assert.equal(engineeringRows(s,'source')[0].id,'R');
 assert.equal(previewEngineeringBatch(s,req({material:'A106',materialDensity_kg_m3:7850})).ok,false);
});
test('material change requires explicit density; exact schedule dimensions only and no source or known mass overwrite',()=>{
 const s=model();assert.equal(previewEngineeringBatch(s,req({material:'A106'})).ok,false);const material=previewEngineeringBatch(s,req({material:'A106',materialDensity_kg_m3:7850}));assert.ok(material.ok);assert.equal(commitEngineeringBatch(s,material).segments[0].properties.pipe.materialDensity_kg_m3,7850);
 const section=previewEngineeringBatch(s,req({schedule:'STD'}));assert.ok(section.ok,JSON.stringify(section.errors));const t=commitEngineeringBatch(s,section);assert.ok(t.segments[0].properties.pipe.wall_mm>0);
 assert.equal(previewEngineeringBatch(s,req({schedule:'NOT-A-SCHEDULE'})).ok,false);
 assert.equal(previewEngineeringBatch({...s,segments:[p('P','A','B',{massKg:12}),s.segments[1]]},req({schedule:'STD'})).ok,false);
});
