import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {approvedCatalogueManifest,unpackApproved,resolveApprovedRows} from '../src/sketcher/masterDb/approvedCatalogue.js';
import {previewCatalogueElbow,commitCatalogueElbow,fitCatalogueElbow} from '../src/sketcher/commands/fitCatalogueElbow.js';
import {swapGraphPatch} from '../src/sketcher/commands/graphPatchHistory.js';
import {elbowRenderPose} from '../src/sketcher/adapters/sourcePhysicalEvidence.js';
import {routeDirection} from '../src/sketcher/commands/routeStation.js';
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),sub=(a,b)=>a.map((x,i)=>x-b[i]),scale=(p,k)=>p.map(x=>x*k),mag=p=>Math.hypot(...p);
const eq=(a,b,tol=1e-7)=>assert.ok(Math.abs(a-b)<=tol,`${a} != ${b}`);
const node=(pos,more={})=>({type:'free',pos,...more});
const q45={componentType:'ELBOW_45',nps:4,schedule:'STD'};
const synthetic={row:{c2e_mm:75,dn:100,od_mm:114.3,angle_deg:45},query:q45,source:'synthetic verification only'};
function stateFor(hit=synthetic,length=1000,axis=[0,0,1],second=[0,Math.SQRT1_2,-Math.SQRT1_2]){
 const p={type:'PIPE',nps:hit.query.nps,bore:Number(hit.row.dn),od_mm:hit.row.od_mm,schedule:hit.query.schedule,massKg:20};
 return {nodes:{A:node(scale(axis,length)),B:node([0,0,0]),C:node(scale(second,length))},segments:[{id:'P1',startNode:'A',endNode:'B',properties:p},{id:'P2',startNode:'B',endNode:'C',properties:{...p,massKg:40}}],modelRevision:1,interactionEpoch:3,interactionMode:'edit',history:{past:[],future:[]}};
}
const assertBend=(hit,state)=>{
 const p=previewCatalogueElbow(state,'B',hit);assert.ok(p);
 const theta=Number(hit.query.componentType.split('_')[1])*Math.PI/180,R=hit.row.c2e_mm/Math.tan(theta/2),L=R*theta;
 eq(p.radiusMm,R);eq(p.arcLengthMm,L);eq(mag(sub(p.arrival,state.nodes.B.pos)),hit.row.c2e_mm);eq(mag(sub(p.departure,state.nodes.B.pos)),hit.row.c2e_mm);
 const tx=commitCatalogueElbow(state,p);assert.ok(tx);const bend=tx.segments.find(s=>s.id===tx.selectedSegmentId),arc=elbowRenderPose(bend,tx.nodes);assert.ok(arc);
 eq(bend.length,L);eq(mag(sub(arc.arrival,arc.center)),R);eq(mag(sub(arc.departure,arc.center)),R);eq(dot(arc.start,arc.end),Math.cos(theta));
 const u=sub(state.nodes.A.pos,state.nodes.B.pos),w=sub(state.nodes.C.pos,state.nodes.B.pos);
 eq(dot(arc.start,u)/mag(u),0);eq(dot(arc.end,w)/mag(w),0);
 eq(dot(routeDirection({...tx,draftingState:{lastSegmentId:bend.id}},bend.endNode),w)/mag(w),1);
 const legs=tx.segments.filter(s=>s.id==='P1'||s.id==='P2');assert.equal(legs.length,2);
 for(const [i,s] of legs.entries()){eq(s.length,p.legs[i].retainedLengthMm);eq(s.properties.massKg,(i===0?20:40)*p.legs[i].retainedLengthMm/p.legs[i].lengthMm);}
 assert.deepEqual(bend.properties.catalogueRecord,hit.row);assert.equal(bend.properties.propertySource,hit.source);
 assert.equal(tx.history.past.length,1);
 const undo=swapGraphPatch(tx.nodes,tx.segments,tx.history.past[0]);assert.deepEqual(undo.nodes,state.nodes);assert.deepEqual(undo.segments,state.segments);
 const redo=swapGraphPatch(undo.nodes,undo.segments,undo.inverse);assert.deepEqual(redo.nodes,tx.nodes);assert.deepEqual(redo.segments,tx.segments);
};
test('actual approved 45 degree catalogue rows: tangent geometry, mass custody, exact preview/apply and undo-redo',()=>{
 const base=new URL('../src/sketcher/masterDb/data/extended/',import.meta.url),rows=unpackApproved(approvedCatalogueManifest.families.ELBOW_45.chunks.map(c=>JSON.parse(readFileSync(new URL(c.file,base)))));
 let count=0;for(const row of rows){const hit=resolveApprovedRows({componentType:'ELBOW_45',nps:row.nps,schedule:row.schedule},rows);if(!hit?.row.c2e_mm||!(hit.row.od_mm>0)||hit.row.c2e_mm/Math.tan(Math.PI/8)<=hit.row.od_mm/2)continue;
  assertBend(hit,stateFor(hit,Math.max(1000,hit.row.c2e_mm*8)));count++;
 }
 assert.ok(count>=10,`too few valid catalogue rows: ${count}`);console.log('Approved real 45° rows verified:',count);
});
test('90 degree planner and arbitrary 3D 45 degree rotation (legacy apply unchanged for authored pipes)',()=>{
 const hit={...synthetic,query:{...q45,componentType:'ELBOW_90'},row:{...synthetic.row,angle_deg:90,c2e_mm:150}};
 assertBend(hit,stateFor(hit,1000,[0,0,1],[1,0,0]));
 const u=[1/Math.sqrt(3),1/Math.sqrt(3),1/Math.sqrt(3)],v=[Math.SQRT1_2,-Math.SQRT1_2,0],w=u.map((x,i)=>(v[i]-x)*Math.SQRT1_2);
 const s=stateFor(synthetic,1000,u,w);assertBend(synthetic,s);assert.ok(fitCatalogueElbow(s,'B',synthetic));
});
test('refuse mismatched corner, dimensions, source ownership, protected support or port, and stale preview',()=>{
 const s=stateFor();const p=previewCatalogueElbow(s,'B',synthetic);assert.ok(p);
 for(const state of [stateFor(synthetic,75),stateFor(synthetic,1000,[0,0,1],[1,0,0]),{...s,interactionMode:'view'},
   {...s,nodes:{...s.nodes,B:node([0,0,0],{supportType:'anchor'})}},
   {...s,nodes:{...s.nodes,B:node([0,0,0],{meta:{uxmlElbows:[{sourceId:'protected'}]}})}},
   {...s,nodes:{...s.nodes,A:node([0,0,1000],{meta:{sourceTopology:'uxml-source-node-ids/v1'}})}},
   {...s,nodes:{...s.nodes,S:node([0,0,30],{meta:{sourceSupportRecords:['S1']}})}},
   {...s,nodes:{...s.nodes,S:node([0,0,75])}},
   {...s,segments:[{...s.segments[0],properties:{...s.segments[0].properties,sourceComponentUid:'pipe1'}},s.segments[1]]},
   {...s,segments:[{...s.segments[0],properties:{...s.segments[0].properties,bore:80}},s.segments[1]]},
   {...s,segments:[{...s.segments[0],properties:{...s.segments[0].properties,od_mm:100}},s.segments[1]]},
   {...s,segments:[{...s.segments[0],properties:{...s.segments[0].properties,schedule:'XS'}},s.segments[1]]},
   {...s,segments:[{...s.segments[0],properties:{...s.segments[0].properties,pipe:{schedule:'SCH80'}}},s.segments[1]]},
   {...s,sourceModel:{records:[{id:'R1',entityIds:['P1']}]}},
   {...s,sourceModel:{records:[{id:'R1',entityIds:['B']}]}},
   {...s,sourceModel:{links:[{canonicalSourceNode:'B'}]}},
   {...s,nodes:{...s.nodes,S:node([0,0,30])},sourceModel:{records:[{id:'SUP',entityIds:['S']}]}},
   {...s,sourceModel:{links:[{nearestReferencedPorts:[{id:'A'}]}]}}])assert.equal(previewCatalogueElbow(state,'B',synthetic),null);
 for(const row of [{...synthetic.row,angle_deg:90},{...synthetic.row,c2e_mm:NaN},{...synthetic.row,od_mm:1000}])assert.equal(previewCatalogueElbow(s,'B',{...synthetic,row}),null);
 for(const changed of [{...s,modelRevision:2},{...s,interactionEpoch:4},{...s,nodes:{...s.nodes}},{...s,segments:[...s.segments]},{...s,sourceModel:{records:[]}},{...s,interactionMode:'view'}])assert.equal(commitCatalogueElbow(changed,p),null);
});
test('adjacent fittings reserve both-end cutbacks using the remaining live pipe, not the original corner span',()=>{
 const hit={...synthetic,query:{...q45,componentType:'ELBOW_90'},row:{...synthetic.row,angle_deg:90,c2e_mm:100}};
 for(const shared of [199,250]){
  const s=stateFor(hit,1000,[0,0,1],[1,0,0]);s.nodes.C=node([shared,0,0]);s.nodes.D=node([shared,1000,0]);s.segments.push({id:'P3',startNode:'C',endNode:'D',properties:{...s.segments[1].properties}});
  const first=fitCatalogueElbow(s,'B',hit);assert.ok(first);eq(first.segments.find(x=>x.id==='P2').length,shared-100);
  const second=fitCatalogueElbow({...s,...first},'C',hit);
  if(shared===199)assert.equal(second,null);else{assert.ok(second);eq(second.segments.find(x=>x.id==='P2').length,shared-200);}
 }
});

test('catalogue takeout is used without rounded developed length; exact section mismatch refused',()=>{
 const hit={...synthetic,row:{...synthetic.row,c2e_mm:75.123,developedLength_mm:140.01}};
 const s=stateFor(hit),p=previewCatalogueElbow(s,'B',hit);assert.ok(p);
 eq(p.radiusMm,75.123/Math.tan(Math.PI/8));assert.notEqual(p.arcLengthMm,hit.row.developedLength_mm);
 const mismatch={...s,segments:[{...s.segments[0],properties:{...s.segments[0].properties,od_mm:114.301}},s.segments[1]]};
 assert.equal(previewCatalogueElbow(mismatch,'B',hit),null);
 const mutable=structuredClone(hit),preview=previewCatalogueElbow(s,'B',mutable);mutable.row.c2e_mm=80;
 eq(commitCatalogueElbow(s,preview).segments.find(v=>v.type==='ELBOW').length,p.arcLengthMm);
 preview.result.row.c2e_mm=80;assert.equal(commitCatalogueElbow(s,preview),null);
});

test('explicit auto-elbow choice applies route turn and fitting atomically; incompatible turn refuses new leg',async()=>{
 const {routeWithElbow}=await import('../src/sketcher/commands/routeWithElbow.js');
 const base={nodes:{A:{pos:[0,0,0],type:'free'},B:{pos:[1000,0,0],type:'free'}},segments:[{id:'S001',startNode:'A',endNode:'B',type:'PIPE',bore:100,material:'Carbon Steel'}],draftingState:{isDrawing:true,startNodeId:'B'},routeBore:100,defaultMaterial:'Carbon Steel',history:{past:[],future:[]},sourceModel:null,interactionMode:'edit'};
 const choice={query:{componentType:'ELBOW_90',nps:4,schedule:'40'},row:{dn:100,od_mm:114.3,c2e_mm:152,componentWeight_kg:3},source:'explicit reviewed fixture'};
 const a=routeWithElbow({...base,routeElbowChoice:choice},[1000,1000,0]);assert.ok(a);assert.equal(a.segments.length,3);assert.equal(a.history.past.length,1);assert.equal(a.segments.filter(s=>s.type==='ELBOW').length,1);
 assert.equal(routeWithElbow({...base,routeElbowChoice:choice},[1000,100,0]),null);
 const plain=routeWithElbow(base,[1000,1000,0]);assert.equal(plain.segments.length,2);
});
