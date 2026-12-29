import test from 'node:test';import assert from 'node:assert/strict';
import {scanBulkFix,previewBulkFix,commitBulkFix} from '../src/sketcher/commands/reviewedBulkFix.js';
import {previewAuthoredSupport,commitAuthoredSupport,authoredSupportHolds} from '../src/sketcher/commands/authoredSupport.js';
import {swapGraphPatch} from '../src/sketcher/commands/graphPatchHistory.js';
const n=x=>({type:'free',pos:[x,0,0]}),p=(id,a,b,props)=>({id,startNode:a,endNode:b,properties:{type:'PIPE',...props}});
const make=()=>({nodes:{A:n(0),B:n(1000),C:n(2000),D:n(3000),E:n(4000),F:n(5000)},segments:[p('P','A','B',{bore:100,schedule:'SCH 40',od_mm:114.3}),p('Q','B','C',{nps:4,schedule:'40.0',wall_mm:6.02}),p('R','C','D',{od_mm:114.3,schedule:'40',manualLock:true}),p('S','D','E',{bore:100,nps:6,schedule:'40'}),p('T','E','F',{od_mm:114.3,schedule:'40',sourceComponentUid:'source1'})],sourceModel:null,interactionMode:'edit',modelRevision:1,interactionEpoch:1,history:{past:[],future:[]}});
test('source-style exact catalogue blank fill by declared size/schedule: both independent dimensions, no existing values overwritten',()=>{
 const s=make(),before=structuredClone(s),scan=scanBulkFix(s,{kind:'missingSections'},'Z');assert.deepEqual(scan.rows.map(r=>[r.id,r.eligible]),[['P',true],['Q',true],['R',false],['S',false],['T',false]]);
 const pr=previewBulkFix(s,scan,['P','Q'],'Z');assert.ok(pr.ok,pr.message);assert.deepEqual(pr.changes,[{id:'P',field:'wall_mm',before:null,after:6.02},{id:'Q',field:'od_mm',before:null,after:114.3}]);assert.deepEqual(s,before);const tx=commitBulkFix(s,pr,'Z');assert.equal(tx.segments[0].properties.od_mm,114.3);assert.equal(tx.segments[0].properties.wall_mm,6.02);assert.equal(tx.segments[1].properties.wall_mm,6.02);assert.equal(tx.segments[1].properties.od_mm,114.3);assert.equal(tx.segments[0].properties.bulkSectionReview.row.schedule,'40');assert.deepEqual(tx.segments.slice(2),s.segments.slice(2));assert.equal(tx.history.past.length,1);
 assert.deepEqual(swapGraphPatch(tx.nodes,tx.segments,tx.history.past[0]).segments,s.segments);assert.equal(commitBulkFix({...s,modelRevision:2},pr,'Z'),null);assert.equal(previewBulkFix(s,scan,['P','T'],'Z').ok,false);
});
test('ambiguous, invalid, zero, consumed wall and incomplete input refuse instead of standard guess',()=>{
 for(const props of [{bore:100},{bore:100,schedule:'bogus'},{bore:100,od_mm:114.4,schedule:'40'},{bore:100,od_mm:0,schedule:'40'},{bore:100,schedule:'40',corrosion_mm:7},{bore:100,schedule:'40',pipe:{schedule:'80'}},{nps:4,dn_mm:150,schedule:'40'},{bore:100,schedule:'40',wall_mm:0}]){
  const s=make();s.segments[0].properties={type:'PIPE',...props};const sc=scanBulkFix(s,{kind:'missingSections'},'Z');assert.equal(sc.rows.find(r=>r.id==='P').eligible,false,JSON.stringify(props));
 }
 const s=make();s.sourceModel={records:[]};assert.ok(scanBulkFix(s,{kind:'missingSections'},'Z').rows.every(r=>!r.eligible));
});
function springState(){
 let s=make();s.segments=s.segments.slice(0,3).map(m=>({...m,properties:{type:'PIPE',bore:100,od_mm:114.3,wall_mm:6.02}}));delete s.nodes.E;delete s.nodes.F;
 for(const [id,rate,preload] of [['A',null,120],['B',250,null],['C',0,90],['D',null,null]]){
  const p=previewAuthoredSupport(s,{nodeId:id},{tag:'SPR-'+id,rows:[{id:'R1',kind:'SPRING',axis:'Z',rate,preload}],nextRowNumber:2},'Z');assert.ok(p);s={...s,...commitAuthoredSupport(s,p)};
 }
 return {...s,history:{past:[],future:[]}};
}
test('bulk missing spring owner: reviewed authored exact stations, positive verified fields, preserved existing rate/preload, one Undo',()=>{
 const s=springState(),sc=scanBulkFix(s,{kind:'springs',rate:'500',preload:'200'},'Z');assert.deepEqual(sc.rows.map(r=>[r.id,r.eligible]),[['A',true],['B',true],['D',true]]);const p=previewBulkFix(s,sc,['A','B','D'],'Z');assert.ok(p.ok,p.message);const tx=commitBulkFix(s,p,'Z');assert.equal(tx.nodes.A.spring_N_per_mm,500);assert.equal(tx.nodes.A.spring_preload_N,120);assert.equal(tx.nodes.B.spring_N_per_mm,250);assert.equal(tx.nodes.B.spring_preload_N,200);assert.equal(tx.nodes.D.spring_N_per_mm,500);assert.equal(tx.nodes.D.spring_preload_N,200);assert.deepEqual(tx.nodes.C,s.nodes.C);assert.deepEqual(authoredSupportHolds(tx.nodes,'Z',tx.segments).map(r=>r.id),['C']);assert.equal(tx.history.past.length,1);assert.deepEqual(swapGraphPatch(tx.nodes,tx.segments,tx.history.past[0]).nodes,s.nodes);
 const missing=scanBulkFix(s,{kind:'springs',rate:'',preload:'200'},'Z');assert.equal(missing.rows.find(r=>r.id==='A').eligible,false);assert.equal(missing.rows.find(r=>r.id==='B').eligible,true);
 const moved={...s,nodes:{...s.nodes,A:{...s.nodes.A,pos:[1,0,0]}}};assert.equal(scanBulkFix(moved,{kind:'springs',rate:500,preload:200},'Z').rows.find(r=>r.id==='A').eligible,false);assert.equal(commitBulkFix(s,p,'Y'),null);
});
