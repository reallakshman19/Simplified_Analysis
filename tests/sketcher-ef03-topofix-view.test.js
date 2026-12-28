import test from 'node:test';import assert from 'node:assert/strict';
import {topologyView,pairWitness,topologyRepairWitness} from '../src/sketcher/topology/topofixView.js';
import {planAutoConnect} from '../src/sketcher/topology/repairPlan.js';
const pipe={type:'PIPE',od_mm:114.3,wall_mm:6.02,material:'A106'},node=x=>({pos:[x,0,0],type:'free'}),state=()=>({nodes:{A:node(0),B:node(100),C:node(100.5),D:node(200),E:node(500)},segments:[{id:'P',startNode:'A',endNode:'B',properties:pipe},{id:'Q',startNode:'C',endNode:'D',properties:pipe}],sourceModel:null,modelRevision:1});
test('read-only topology canvas projection uses distinct group colours, actual free ends and orphan position',()=>{
 const s=state(),before=JSON.stringify(s),v=topologyView(s.nodes,s.segments);assert.equal(v.groups.length,2);assert.notEqual(v.lines[0].color,v.lines[1].color);assert.deepEqual(v.ends.map(e=>e.id),['A','B','C','D']);assert.deepEqual(v.orphans,[{id:'E',pos:[500,0,0]}]);assert.deepEqual(pairWitness(s.nodes,['B','C']).delta,[.5,0,0]);assert.equal(JSON.stringify(s),before);
});
test('selected candidate preview exact member length and group delta, unchanged original graph and stale/source-owned refusal',()=>{
 const s=state(),before=JSON.stringify(s),p=planAutoConnect({...s,toleranceMm:1});assert.equal(p.pairs.length,1);const id=p.pairs[0].id,v=topologyRepairWitness(s,p,[id]);assert.equal(v.ok,true);assert.equal(v.groupCountBefore,2);assert.equal(v.groupCountAfter,1);assert.equal(v.rows[0].memberId,'Q');assert.equal(v.rows[0].oldLength,99.5);assert.equal(v.rows[0].newLength,100);assert.equal(JSON.stringify(s),before);
 assert.equal(topologyRepairWitness({...s,modelRevision:2},p,[id]).ok,false);assert.equal(topologyRepairWitness(s,p,[]).ok,false);const source={...s,sourceModel:{rawText:'private synthetic witness'}};assert.equal(planAutoConnect({...source,toleranceMm:1}).ok,false);assert.equal(topologyRepairWitness(source,p,[id]).ok,false);
});
