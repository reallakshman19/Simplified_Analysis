import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stagedToSketch} from '../src/sketcher/adapters/stagedToSketch.js';
import {routePipe,typedTarget} from '../src/sketcher/commands/routeTransaction.js';
test('actual ASIM source custody and graph integrity',()=>{
 const data=JSON.parse(readFileSync(new URL('../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',import.meta.url),'utf8'));
 const r=stagedToSketch(data);assert.equal(r.summary.records,4608);assert.equal(r.summary.branches,276);
 assert.equal(r.summary.represented+r.summary.unrepresented,4608);
 assert.equal(new Set(r.sourceModel.records.map(x=>x.id)).size,4608);
 assert.ok(r.segments.every(s=>r.nodes[s.startNode]&&r.nodes[s.endNode]));
 assert.ok(Object.values(r.nodes).every(n=>n.pos.every(Number.isFinite)));
 assert.ok(r.sourceModel.records.every(r=>r.raw&&r.sourceUid));
 assert.ok(r.diagnostics.some(d=>d.code==='BRANCH_LINKS_NOT_INFERRED'));
});
test('routing transaction creates endpoint and segment together',()=>{
 const state={nodes:{N001:{pos:[0,0,0]}},segments:[],draftingState:{isDrawing:true,startNodeId:'N001'},routeBore:150,defaultMaterial:'CARBON STEEL'};
 const result=routePipe(state,[100,0,0]);assert.equal(result.segments[0].endNode,'N002');assert.equal(result.segments[0].bore,150);assert.equal(Object.keys(state.nodes).length,1);assert.equal(state.segments.length,0);
 assert.equal(routePipe(state,[0,0,0]),null);assert.deepEqual(typedTarget('-500','axis',[1,2,3],'Z'),[1,2,-497]);assert.deepEqual(typedTarget('1,2,3','xyz',null,'X'),[1,2,3]);
});
