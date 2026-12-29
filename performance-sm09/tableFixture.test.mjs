import test from 'node:test';import assert from 'node:assert/strict';
import {SIZES,tableFixture,operationPlan,COMMON_HEADERS,summary} from './tableFixture.mjs';
for(const size of SIZES)test('SM09 independent operation oracle '+size,()=>{
 const f=tableFixture(size),{initial,steps}=operationPlan(f);
 assert.equal(f.segments.length,size);assert.equal(new Set(f.segments.map(s=>s.id)).size,size);assert.equal(Object.keys(f.nodes).length,size+size/50);
 assert.deepEqual(initial.ids,Array.from({length:20},(_,i)=>'S'+i));assert.equal(steps.length,100);
 assert.equal(steps.filter(s=>s.phase==='first-use').length,8);assert.equal(steps.filter(s=>s.action==='pick').length,30);
 for(const s of steps){assert.equal(s.expected.ids.length,20);assert.equal(new Set(s.expected.ids).size,20);assert.ok(s.expected.page<=s.expected.pages);if(s.action==='pick')assert.equal(s.expected.selected,s.value);}
 assert.equal(steps.at(-1).expected.selected,'S0');assert.equal(steps.filter(s=>s.actionKey==='filter:L003')[0].expected.total,size/10);assert.equal(COMMON_HEADERS.length,14);
});
test('summary reports first-use, warm and DOM counts without fabricated samples',()=>{
 const x={actionKey:'sort:id',phase:'first-use',actionMs:1,settledMs:10,heapBytes:42,rowCount:20,render:{batches:1,records:2,addedRows:1,removedRows:1},delta:{LayoutCount:2,TaskDuration:.01}};
 const r=summary([x,{...x,phase:'warm',actionMs:3,heapBytes:43}]);assert.equal(r.overall.count,2);assert.equal(r.overall.actionP95Ms,3);assert.equal(r.overall.sampledHeapPeakBytes,43);assert.equal(r.overall.tableMutationBatches,2);assert.equal(r.actions['sort:id']['first-use'].count,1);assert.equal(r.actions['sort:id'].warm.actionP50Ms,3);
});
