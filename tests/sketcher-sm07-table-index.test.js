import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {engineeringIndex,visibleEngineeringRows,engineeringPage,checkedEngineeringTargets,engineeringCheckable,engineeringRows,previewEngineeringBatch,commitEngineeringBatch} from '../src/sketcher/commands/engineeringTable.js';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {swapGraphPatch} from '../src/sketcher/commands/graphPatchHistory.js';

const kinds=['members','nodes','supports','lines','sections','source','support review','cases/settings'];
const legacyVisible=(rows,query,sort,active)=>rows.filter(r=>(active===null||active.has(r.id)||r.members?.some(x=>active.has(x))||r.ports?.some(x=>active.has(x)))&&[r.id,r.line,r.type,r.tag].join(' ').toLowerCase().includes(query.toLowerCase())).sort((a,b)=>String(a[sort]??'').localeCompare(String(b[sort]??''),undefined,{numeric:true}));
const makeGraph=N=>({
 nodes:Object.fromEntries(Array.from({length:N+1},(_,i)=>['N'+i,{pos:[i*100,0,0],type:i===0?'anchor':'free'}])),
 segments:Array.from({length:N},(_,i)=>({id:'S'+(N-i),startNode:'N'+i,endNode:'N'+(i+1),properties:{type:i%3===0?'PIPE':'TUBE',lineId:'L'+i%4,pipe:{dn_mm:100,od_mm:114.3,wall_mm:6.02,schedule:'STD',material:'A106-B',materialDensity_kg_m3:7850},operating:{designPressure_barg:i===0?0:null}}})),
 interactionMode:'edit',modelRevision:3,interactionEpoch:1,history:{past:[],future:[]},sourceModel:null,
});

test('SM07 lazy page parity: exact WT01 rows, filters, sorting, groups, selected scope and page clamp',()=>{
 const wt=readFileSync(new URL('./fixtures/uxml/editor-wt01-c2.uxml',import.meta.url),'utf8');
 const state={...prepareSourceImport('uxml',wt,{verticalAxis:'Z'}),verticalAxis:'Z'};
 assert.equal(state.segments.length,34);
 for(const kind of kinds){
  const rows=engineeringRows(state,kind),index=engineeringIndex(state,kind);
  assert.equal(index.rows.length,rows.length);
  for(const sort of ['id','type','line'])for(const query of ['','PiPe','S-','not found'])for(const active of [null,new Set([state.segments[0].id,'U1'])]){
   const expected=legacyVisible(rows,query,sort,active),visible=visibleEngineeringRows(index,{query,sort,active});
   assert.deepEqual(visible.map(r=>r.id),expected.map(r=>r.id));
   for(const page of [0,1,3]){
    const got=engineeringPage(state,visible,page),pages=Math.max(1,Math.ceil(expected.length/20)),current=Math.min(page,pages-1);
    assert.deepEqual(got,{pages,current,rows:expected.slice(current*20,current*20+20)});
   }
  }
  const checked=new Set(index.rows.filter(engineeringCheckable).map(r=>r.id));
  assert.deepEqual(checkedEngineeringTargets(index,checked),[...new Set(rows.filter(r=>checked.has(r.id)).flatMap(r=>['line','section'].includes(r.kind)?r.members:r.kind==='member'?[r.id]:[]))]);
  assert.ok(index.sorted.size<=3);
 }
});

test('SM07 member summary never reads engineering or physical detail; hydration only 20 visible records, current coordinates and profile',()=>{
 const s=makeGraph(73),detailReads=new Set();
 for(const m of s.segments){
  const p=m.properties;
  const remember=(field,value)=>Object.defineProperty(p,field,{enumerable:true,get(){detailReads.add(m.id);return value;}});
  remember('pipe',p.pipe);
  remember('sourceProcess',{format:'UXML',temperature_C:120,pressure_MPa:1.2});
  remember('sourceElbowArc',null);
 }
 const index=engineeringIndex({segments:s.segments});
 const visible=visibleEngineeringRows(index);
 assert.equal(detailReads.size,0);
 const a=engineeringPage(s,visible,0);
 assert.equal(a.rows.length,20);assert.deepEqual(detailReads,new Set(a.rows.map(r=>r.id)));
 assert.equal(a.rows[0].effective.basis,'Unbound · Calc settings not authored');
 detailReads.clear();
 const b=engineeringPage(s,visible,1);
 assert.deepEqual(detailReads,new Set(b.rows.map(r=>r.id)));assert.equal(b.rows.length,20);
 detailReads.clear();
 const m=visible[20].member;
 const nodes={...s.nodes,[m.startNode]:{...s.nodes[m.startNode],pos:[8000,0,0]}};
 const c=engineeringPage({...s,nodes,sketchCaseProfile:{useMemberProcess:true}},visible,1);
 assert.equal(c.rows[0].length.materialLengthMm,Math.abs(8000-nodes[m.endNode].pos[0]));
 assert.equal(c.rows[0].effective.pressure_barg,12);
 assert.deepEqual(detailReads,new Set(b.rows.map(r=>r.id)));
 // Filter- and sort-only work never hydrate further members and bounded sort
 // cache reuses existing order for unfiltered query and sort.
 detailReads.clear();
 assert.equal(visibleEngineeringRows(index),visible);
 const filtered=visibleEngineeringRows(index,{query:'L2',sort:'type',active:null});
 assert.ok(filtered.length>0);assert.equal(detailReads.size,0);
});

test('SM07 duplicate IDs retain exact independent evidence; stable tie ordering and explicit checked hidden rows, atomic batch unchanged',()=>{
 const s=makeGraph(45);
 const dup={...s,segments:[...s.segments,{...s.segments.at(-1),properties:{...s.segments.at(-1).properties,operating:{designPressure_barg:17}}}]};
 const matches=visibleEngineeringRows(engineeringIndex(dup),{query:'S1'});
 const p=engineeringPage(dup,matches,0).rows.filter(r=>r.id==='S1');
 assert.equal(p.length,2);assert.deepEqual(p.map(r=>r.fields.pressure_barg),[null,17]);
 const index=engineeringIndex(s),visible=visibleEngineeringRows(index,{query:'S1'});
 assert.ok(visible.some(r=>r.id==='S1'));assert.ok(!visible.some(r=>r.id==='S45'));
 // Original document order, not check order, filter or sort.
 const ids=checkedEngineeringTargets(index,new Set(['S1','S45']));
 assert.deepEqual(ids,['S45','S1']);
 const preview=previewEngineeringBatch(s,{ids,mode:'fill',source:'manual',values:{pressure_barg:9}});
 assert.ok(preview.ok);assert.deepEqual(preview.changes.map(r=>r.id),['S1']);assert.deepEqual(preview.skipped.map(r=>r.id),['S45']);
 assert.equal(commitEngineeringBatch({...s,modelRevision:s.modelRevision+1},preview),null);
 const committed=commitEngineeringBatch(s,preview);
 assert.equal(committed.history.past.length,1);assert.equal(committed.segments.at(-1).properties.operating.designPressure_barg,9);
 const undo=swapGraphPatch(committed.nodes,committed.segments,committed.history.past[0]);
 assert.deepEqual(undo.nodes,s.nodes);assert.deepEqual(undo.segments,s.segments);
});
