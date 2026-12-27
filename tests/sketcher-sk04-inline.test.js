import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {placeCatalogueInline,placeCustomRigidInline,currentCataloguePorts} from '../src/sketcher/commands/placeCatalogueInline.js';
import {inlineInsertionTransaction} from '../src/sketcher/commands/segmentTransactions.js';
import {swapGraphPatch} from '../src/sketcher/commands/graphPatchHistory.js';
import {resolveApprovedRows,unpackApproved,approvedCatalogueManifest} from '../src/sketcher/masterDb/approvedCatalogue.js';

const make=()=>({nodes:{a:{pos:[0,0,0],type:'free'},b:{pos:[1000,0,0],type:'free'}},segments:[{id:'p',type:'PIPE',startNode:'a',endNode:'b',length:1000,properties:{type:'PIPE',pipe:{nps:4,dn_mm:100},componentWeight_kg:100}}],history:{past:[],future:[]}});
const hit=(family,rating='300',facing='RF')=>resolveApprovedRows({componentType:family,nps:4,rating,facing},unpackApproved(approvedCatalogueManifest.families[family].chunks.map(c=>JSON.parse(fs.readFileSync(new URL('../src/sketcher/masterDb/data/extended/'+c.file,import.meta.url))))));
const place=(s,r,station)=>placeCatalogueInline(s,'p',r,station);
function verify(s,next,expectedStart,expectedEnd,mass){
 assert.ok(next);const c=next.segments.find(x=>x.id===next.selectedSegmentId);
 assert.equal(next.nodes[c.startNode].pos[0],expectedStart);
 assert.equal(next.nodes[c.endNode].pos[0],expectedEnd);
 assert.equal(c.properties.componentWeight_kg,mass);
 assert.ok(Math.abs(next.segments.reduce((n,x)=>n+x.length,0)-1000)<1e-9);
 assert.ok(Math.abs(next.segments.filter(x=>x.type==='PIPE').reduce((n,x)=>n+x.properties.componentWeight_kg,0)-(100-(expectedEnd-expectedStart)/10))<1e-9);
 assert.deepEqual(currentCataloguePorts(c,next.nodes).map(p=>p.direction.map(x=>x||0)),[[-1,0,0],[1,0,0]]);
 const tx=inlineInsertionTransaction(s,'p',next);assert.ok(tx);
 const undo=swapGraphPatch(tx.nodes,tx.segments,tx.history.past.at(-1));assert.deepEqual(undo.nodes,s.nodes);assert.deepEqual(undo.segments,s.segments);
 const redo=swapGraphPatch(undo.nodes,undo.segments,undo.inverse);assert.deepEqual(redo.nodes,next.nodes);assert.deepEqual(redo.segments,next.segments);
 return c;
}
test('each approved sourced valve family exact datum and mass custody',()=>{
 for(const [family,facing] of [['VALVE_GLOBE','RF'],['VALVE_SWING_CHECK','RF'],['VALVE_CONTROL','RF'],['VALVE_WAFER_CHECK','NA'],['VALVE_BUTTERFLY_WAFER','NA']]){
  const r=hit(family,'300',facing);assert.ok(r,family);assert.ok(r.row.faceToFace_mm>0,family);
  const s=make(),L=r.row.faceToFace_mm;
  for(const [datum,d,lo] of [['start',400,400],['center',500,500-L/2],['end',600,600-L]]){
   const c=verify(s,place(s,r,{datum,station_mm:d}),lo,lo+L,r.row.componentWeight_kg??null);
   assert.equal(c.properties.catalogueRecord,r.row);assert.equal(c.properties.propertySource,r.source);
  }
 }
});
test('free endpoint start and end use existing physical terminal without moving far joint',()=>{
 const r=hit('VALVE_WAFER_CHECK','300','NA'),L=r.row.faceToFace_mm;
 for(const [datum,station_mm,lo] of [['start',0,0],['end',1000,1000-L]]){
  const s=make();s.nodes[datum==='start'?'b':'a'].type='anchor';const next=place(s,r,{datum,station_mm});const c=verify(s,next,lo,lo+L,r.row.componentWeight_kg);
  assert.equal(next.segments.length,2);assert.equal(next.nodes.a,s.nodes.a);assert.equal(next.nodes.b,s.nodes.b);
  assert.equal(next.segments.find(x=>x.type==='PIPE').id,'p');
  assert.equal(datum==='start'?c.startNode:c.endNode,datum==='start'?'a':'b');
 }
});
test('source identity and declared pipe mass stay with pipe only, not new body',()=>{
 const s=make(),p=s.segments[0];p.sourceComponentUid='SRC';Object.assign(p.properties,{sourceComponentUid:'SRC',sourceRecordId:'rec',sourceBranchId:'branch',sourceAttributes:{raw:1}});
 s.sourceModel={records:[{id:'rec',entityIds:['p']}],links:[]};
 const r=hit('VALVE_WAFER_CHECK','300','NA'),next=place(s,r,{datum:'center',station_mm:500});
 const c=next.segments.find(x=>x.id===next.selectedSegmentId);
 assert.equal(c.sourceComponentUid,undefined);assert.equal(c.properties.sourceComponentUid,undefined);assert.equal(c.properties.sourceRecordId,undefined);assert.equal(c.properties.sourceAttributes,undefined);
 assert.equal(c.properties.sourceBranchId,'branch');assert.equal(c.properties.sourceParentSegmentId,'p');
 assert.ok(next.segments.filter(x=>x.type==='PIPE').every(x=>x.properties.sourceRecordId==='rec'));assert.equal(s.sourceModel.records[0].entityIds[0],'p');
});
test('refuse oversize, malformed, unsupported, untrusted weight and protected endpoints',()=>{
 const r=hit('VALVE_WAFER_CHECK','300','NA');
 for(const [datum,station_mm] of [['start',999],['end',0],['center',NaN],['bad',500],['start',-1]])assert.equal(place(make(),r,{datum,station_mm}),null);
 assert.equal(place(make(),{...r,query:{...r.query,nps:6}},{datum:'center',station_mm:500}),null);
 assert.equal(place(make(),{...r,query:{...r.query,componentType:'VALVE_UNKNOWN'}},{datum:'center',station_mm:500}),null);
 for(const bad of [NaN,-1,'8'])assert.equal(place(make(),{...r,row:{...r.row,componentWeight_kg:bad}},{datum:'center',station_mm:500}),null);
 const cases=[s=>s.nodes.a.type='anchor',s=>s.nodes.a.meta={sourceBranchId:'S'},s=>s.nodes.a.supportType='guide',s=>s.nodes.a.restraint={x:true},s=>s.sourceModel={links:[{canonicalSourceNode:'a'}]},s=>s.nodes.c={pos:[0,0,0]},s=>{s.nodes.c={pos:[-100,0,0]};s.segments.push({id:'other',startNode:'c',endNode:'a'});}];
 for(const mutate of cases){const s=make();mutate(s);assert.equal(place(s,r,{datum:'start',station_mm:0}),null);}
 const s=make();s.nodes.c={pos:[500,0,0],type:'anchor'};assert.equal(place(s,r,{datum:'center',station_mm:500}),null);
 const owned=make();owned.segments[0].properties.ownerId='S';assert.equal(place(owned,r,.5),null);
 const view=make();view.interactionMode='view';assert.equal(place(view,r,.5),null);
 const unknown=make();unknown.segments[0].properties.massKg=-1;assert.equal(place(unknown,r,.5),null);
});
test('custom rigid uses exact explicit dimensions and zero body mass, rejects blanks, no inferred shape or stiffness',()=>{
 const s=make();
 const c=verify(s,placeCustomRigidInline(s,'p',{length_mm:150,mass_kg:0,label:'Measured spool'}, {datum:'start',station_mm:0}),0,150,0);
 assert.equal(c.type,'RIGID');assert.equal(c.properties.componentLengthBasis,'USER_EXPLICIT_LENGTH');assert.equal(c.properties.massKg,0);assert.equal(c.properties.massBasis,'USER_EXPLICIT_BODY_MASS');assert.equal(c.properties.rigid,undefined);assert.equal(c.properties.catalogueRecord,undefined);
 assert.equal(placeCustomRigidInline(s,'p',null,.5),null);
 for(const fields of [{mass_kg:''},{mass_kg:-1},{mass_kg:null},{length_mm:1000},{length_mm:'150'},{label:' '}])assert.equal(placeCustomRigidInline(make(),'p',{length_mm:150,mass_kg:0,label:'x',...fields},{datum:'center',station_mm:500}),null);
});
test('stale or altered planner output cannot be transacted',()=>{
 const s=make(),r=hit('VALVE_WAFER_CHECK','300','NA'),next=place(s,r,.5);
 next.nodes.a={pos:[10,0,0],type:'free'};assert.equal(inlineInsertionTransaction(s,'p',next),null);
});
