import test from 'node:test';
import assert from 'node:assert/strict';
import {previewGeneratedBranch,commitGeneratedBranch,rotatedBranchDirection,segmentDistance} from '../src/sketcher/commands/generateCatalogueBranch.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {swapGraphPatch} from '../src/sketcher/commands/graphPatchHistory.js';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`),vector=(a,b)=>a.forEach((x,i)=>near(x,b[i]));
const n=pos=>({pos,type:'free'});
const pipe=(id,A,B,nps=4,od=114.3,wall=6.02,dn=100)=>({id,startNode:A,endNode:B,properties:{type:'PIPE',nps,od_mm:od,wall_mm:wall,bore:dn,schedule:'STD',massKg:20}});
const state=(a=[0,0,0],b=[2000,0,0])=>({nodes:{A:n(a),B:n(b)},segments:[pipe('P','A','B')],sourceModel:null,interactionMode:'edit',activeTool:'select',selectedSegmentId:'P',modelRevision:2,interactionEpoch:3,history:{past:[],future:[]}});
const record=(nps,od,wall,dn)=>({query:{componentType:'PIPE',nps,schedule:'STD'},row:{id:'PIPE-'+nps,od_mm:od,wall_mm:wall,dn},source:'test section witness'});
const equal={query:{componentType:'TEE_STRAIGHT',nps:4,schedule:'STD'},row:{id:'TEEQ',od_mm:114,dn:100,c2e_mm:105,branchC2e_mm:105},source:'test tee witness'};
const reducing={query:{componentType:'TEE_REDUCING',nps:4,branchNps:2,schedule:'STD'},row:{id:'TEER',od_mm:114,dn:100,c2e_mm:105,branchC2e_mm:89,componentWeight_kg:4.99},source:'test reducing tee witness'};
const olet={query:{componentType:'OLET_WELDOLET',nps:2,schedule:'STD'},row:{id:'OLET',od_mm:88.9,height_mm:38.1,componentWeight_kg:.79},source:'test olet witness'};
const p4=record(4,114.3,6.02,100),p2=record(2,60.3,3.91,50);
const input={distanceMm:1000,datum:'start',reference:'Y',angleDeg:0,tailMm:500,oletDatum:'HOST_OD_SURFACE_TO_PORT'};
function exact(s,p,res,branchCut,runCut,dir,center){
 assert.ok(p.ok,p.message);assert.equal(s.history.past.length,0);assert.equal(s.segments.length,1);
 const tx=commitGeneratedBranch(s,p);assert.ok(tx);assert.equal(tx.history.past.length,1);
 assert.equal(buildSketchAnalysisInput({...s,...tx}).settings.deferRun,true);
 assert.equal(tx.nodes.A,s.nodes.A);assert.equal(tx.nodes.B,s.nodes.B);vector(p.summary.center,center);vector(p.summary.direction,dir);
 near(p.summary.branchCutMm,branchCut);near(p.summary.runCutMm,runCut);
 const end=tx.nodes[tx.selectedNodeId].pos;vector(end,center.map((x,i)=>x+(branchCut+500)*dir[i]));
 const branch=tx.segments.find(x=>x.id.includes('branch-pipe'));near(branch.length,500);assert.equal(branch.properties.massKg,undefined);assert.equal(branch.properties.material,undefined);
 assert.equal(branch.properties.catalogueRecord.id,res===equal?'PIPE-4':'PIPE-2');
 const internal=Object.values(tx.nodes).find(n=>n.meta?.internalPort);assert.ok(internal);
 const retained=tx.segments.filter(x=>x.properties?.type==='PIPE'&&x.id!==branch.id).reduce((acc,x)=>acc+x.properties.massKg,0);
 near(retained,20*(2000-2*runCut)/2000);
 const undo=swapGraphPatch(tx.nodes,tx.segments,tx.history.past.at(-1));assert.deepEqual(undo.nodes,s.nodes);assert.deepEqual(undo.segments,s.segments);
 const redo=swapGraphPatch(undo.nodes,undo.segments,undo.inverse);assert.deepEqual(redo.nodes,tx.nodes);assert.deepEqual(redo.segments,tx.segments);
}
test('equal tee rotates around directed X axis, retained run and one atomically undoable graph',()=>{
 const s=state(),p=previewGeneratedBranch(s,'P',{...input,angleDeg:90},equal,p4);
 exact(s,p,equal,105,105,[0,0,1],[1000,0,0]);
 assert.equal(p.summary.ports.length,3);assert.equal(p.tx.segments.length,6);
 assert.ok(p.summary.ports.some(x=>x.role==='branch'&&Math.abs(x.xyz[2]-105)<1e-6));
});
test('reducing tee exact branch OD and 89 mm port without copying full-size mass',()=>{
 const s=state(),p=previewGeneratedBranch(s,'P',{...input,datum:'end',distanceMm:800,reference:'-Y'},reducing,p2);
 exact(s,p,reducing,89,105,[0,-1,0],[1200,0,0]);
 assert.equal(p.tx.segments.find(x=>x.properties.cataloguePortRole==='branch').properties.od_mm,60.3);
 const group=Object.values(p.tx.nodes).find(n=>n.meta?.catalogueTeeGroup).meta.catalogueTeeGroup;
 assert.equal(group.componentWeight_kg,4.99);assert.ok(p.tx.segments.filter(x=>x.properties.catalogueEnvelopeOnly).every(x=>x.properties.componentWeight_kg===null));
});
test('OLET explicit datum with 95.25 mm centre-to-port and no host physical trim',()=>{
 const s=state(),p=previewGeneratedBranch(s,'P',input,olet,p2);
 exact(s,p,olet,95.25,0,[0,1,0],[1000,0,0]);assert.equal(p.summary.ports.length,1);
 assert.equal(p.tx.segments.find(x=>x.type==='OLET').properties.componentWeight_kg,.79);
});
test('non-axis aligned host uses projected reference then right-hand rotation',()=>{
 vector(rotatedBranchDirection([1,1,0],'Z',90),[Math.SQRT1_2,-Math.SQRT1_2,0]);
 vector(rotatedBranchDirection([-1,0,0],'Y',90),[0,0,-1]);
 assert.equal(rotatedBranchDirection([0,1,0],'Y',0),null);
 assert.equal(rotatedBranchDirection([1,0,0],'Z',361),null);
});
test('finite segment closest distances: crossing, disjoint projection, parallel and point',()=>{
 near(segmentDistance([0,0,0],[5,0,0],[2,-4,0],[2,4,0]),0);
 near(segmentDistance([0,0,0],[5,0,0],[8,-4,0],[8,4,0]),3);
 near(segmentDistance([0,0,0],[5,0,0],[2,4,0],[8,4,0]),4);
 near(segmentDistance([0,0,0],[5,0,0],[2,4,0],[2,4,0]),4);
});
test('adverse station, incompatible records, direction, trim and missing exposed length refuse without writes',()=>{
 const s=state();
 for(const [patch,code] of [[{distanceMm:0},'STATION'],[{distanceMm:2000},'STATION'],[{distanceMm:105},'TRIM'],[{distanceMm:1900},'TRIM'],[{reference:'X'},'DIRECTION'],[{angleDeg:361},'DIRECTION'],[{tailMm:0},'DIMENSIONS'],[{tailMm:Infinity},'DIMENSIONS']]){
   const p=previewGeneratedBranch(s,'P',{...input,...patch},equal,p4);assert.equal(p.code,code);assert.equal(commitGeneratedBranch(s,p),null);
 }
 assert.equal(previewGeneratedBranch(s,'P',input,equal,p2).code,'COMPATIBILITY');
 assert.equal(previewGeneratedBranch(s,'P',{...input,oletDatum:''},olet,p2).code,'OLET_DATUM');
 assert.equal(previewGeneratedBranch(s,'P',input,equal,null).code,'RECORD');
 assert.equal(s.history.past.length,0);
});
test('source, manual lock, stale selection/revision/epoch/mode and actual collision refuse',()=>{
 const s=state(),p=previewGeneratedBranch(s,'P',input,equal,p4);
 assert.ok(p.ok);
 for(const patch of [{modelRevision:3},{interactionEpoch:4},{selectedSegmentId:null},{interactionMode:'view'},{activeTool:'draw_pipe'},{nodes:{...s.nodes}},{segments:[...s.segments]},{sourceModel:{records:[]}}])assert.equal(commitGeneratedBranch({...s,...patch},p),null);
 assert.equal(previewGeneratedBranch({...s,sourceModel:{}},'P',input,equal,p4).code,'HOST');
 const locked={...s,segments:[{...s.segments[0],properties:{...s.segments[0].properties,manualLock:true}}]};assert.equal(previewGeneratedBranch(locked,'P',input,equal,p4).code,'HOST');
 const collision={...s,nodes:{...s.nodes,C:n([920,300,0]),D:n([1080,300,0])},segments:[...s.segments,pipe('Q','C','D')]};
 assert.equal(previewGeneratedBranch(collision,'P',input,equal,p4).code,'EXISTING_GEOMETRY');
 const nearby={...s,nodes:{...s.nodes,C:n([1080,200,0]),D:n([1080,400,0])},segments:[...s.segments,pipe('Q','C','D')]};
 assert.equal(previewGeneratedBranch(nearby,'P',input,equal,p4).code,'CLEARANCE');
});
test('known straight clearance and unrelated unknown body explicitly distinguished',()=>{
 const s=state(),other={...s,nodes:{...s.nodes,C:n([1300,200,0]),D:n([1300,400,0]),E:n([1500,0,400]),F:n([1500,300,400])},segments:[...s.segments,pipe('Q','C','D'),{id:'R',startNode:'E',endNode:'F',properties:{type:'VALVE'}}]};
 const p=previewGeneratedBranch(other,'P',input,equal,p4);assert.ok(p.ok,p.message);assert.equal(p.summary.clearance.checked,1);near(p.summary.clearance.minimumGapMm,185.7);assert.deepEqual(p.summary.clearance.unknownMemberIds,['R']);assert.equal(p.summary.clearance.status,'PARTIAL_OTHER_BODIES_UNCHECKED');
 assert.equal(p.tx.segments.find(x=>x.id==='Q'),other.segments[1]);assert.equal(p.tx.nodes.C,other.nodes.C);
});
