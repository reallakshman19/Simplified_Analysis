import test from 'node:test';
import assert from 'node:assert/strict';
import {projectPipeChunkNodes} from '../src/sketcher/viewport/pipeChunkNodes.js';
import {recordNodeChanges} from '../src/sketcher/commands/nodeChanges.js';
import {groupNodeEntries,entryLayout,entryDirtySlots} from '../src/sketcher/viewport/renderIndex.js';
import {buildSpatialChunks,updateSpatialChunks} from '../src/sketcher/viewport/spatialRenderChunks.js';
import {moveNodeToPosition} from '../src/sketcher/commands/moveNodeToPosition.js';
import {attachSourceSupports} from '../src/sketcher/commands/attachSourceSupport.js';
import {swapGraphPatch} from '../src/sketcher/commands/graphPatchHistory.js';
import {swapNodePatch} from '../src/sketcher/commands/nodePatchHistory.js';
import {extractConnectedSystem,buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
const n=(pos)=>({pos,type:'free'});
const p=(id,startNode,endNode,branch='B')=>({id,startNode,endNode,properties:{type:'PIPE',sourceBranchId:branch}});
const state=(nodes,segments)=>({nodes,segments,selectedNodeId:null,selectedSegmentId:null,selectedItems:{nodes:[],segments:[]},history:{past:[],future:[]}});
test('50000 generated spans: local coordinate changes invalidate only incident chunk projections',()=>{
 const nodes=Object.fromEntries(Array.from({length:50001},(_,i)=>['N'+i,n([i,0,0])])),spans=Array.from({length:50000},(_,i)=>p('P'+i,'N'+i,'N'+(i+1)));
 const chunks=Array.from({length:50},(_,i)=>spans.slice(i*1000,(i+1)*1000));
 const a=projectPipeChunkNodes(chunks,nodes,null),next=recordNodeChanges(nodes,{...nodes,N1000:n([1000,5,0])},['N1000']),b=projectPipeChunkNodes(chunks,next,a);
 assert.equal(b.projections.filter((x,i)=>x!==a.projections[i]).length,2);assert.equal(b.projections[2],a.projections[2]);assert.deepEqual(b.projections[0].N1000.pos,[1000,5,0]);assert.equal(b.projections[1].N1000,b.projections[0].N1000);
});
test('dirty node chunk retains exact layout and slot identity',()=>{
 const nodes=Object.fromEntries(Array.from({length:100},(_,i)=>['N'+i,n([i,0,0])])),g=groupNodeEntries(nodes,null),a=buildSpatialChunks(g.groups.free,e=>e[1].pos,10);
 const next=recordNodeChanges(nodes,{...nodes,N17:n([17,1,0])},['N17']),h=groupNodeEntries(next,g),b=updateSpatialChunks(h.groups.free,e=>e[1].pos,10,a);
 const [k,j]=a.slots.get(17);assert.equal(entryLayout(a.chunks[k]),entryLayout(b.chunks[k]));assert.deepEqual(entryDirtySlots(a.chunks[k],b.chunks[k]),[j]);assert.equal(b.chunks.filter((x,i)=>x!==a.chunks[i]).length,1);
});
test('typed coordinate preserves rigid component and exact sparse undo',()=>{
 const s=state({A:n([0,0,0]),B:n([100,0,0]),C:n([500,0,0])},[{...p('V','A','B'),properties:{type:'VALVE'}},p('P','B','C')]);
 const r=moveNodeToPosition(s,'A',[0,20,0]);assert.equal(r.affected,2);assert.deepEqual(r.next.nodes.B.pos,[100,20,0]);assert.equal(r.next.nodes.C,s.nodes.C);assert.deepEqual(swapNodePatch(r.next.nodes,r.next.history.past.at(-1)).nodes,s.nodes);
 assert.equal(moveNodeToPosition(s,'A',[NaN,0,0]),null);
});
test('explicit same-pipe support batch conserves length, source and topology; invalid choices do not attach',()=>{
 const support=(x,y)=>({...n([x,y,0]),meta:{sourceBranchId:'B',sourceSupportRecords:['raw'+x]}});
 const s=state({A:n([0,0,0]),B:n([100,0,0]),S1:support(20,.001),S2:support(70,.002),S3:support(90,3)},[p('P','A','B')]);
 const r=attachSourceSupports(s,['S2','S1','S3'].map(nodeId=>({nodeId,segmentId:'P'})),.01);assert.equal(r.attached,2);assert.equal(r.issues.length,1);const t=r.transaction;
 assert.equal(t.segments.length,3);assert.ok(Math.abs(t.segments.reduce((a,b)=>a+b.length,0)-100)<1e-10);assert.equal(t.nodes.S3,s.nodes.S3);
 assert.deepEqual(t.nodes.S2.meta.sourceSupportAttachment.originalPosition,[70,.002,0]);assert.equal(t.nodes.S2.type,'free');
 const u=swapGraphPatch(t.nodes,t.segments,t.history.past.at(-1));assert.deepEqual(u.nodes,s.nodes);assert.deepEqual(u.segments,s.segments);
 const v=swapGraphPatch(u.nodes,u.segments,u.inverse);assert.deepEqual(v.nodes,t.nodes);assert.deepEqual(v.segments,t.segments);
});
test('connected extraction retains actual full system, excludes nearby disconnected system and warns unresolved source links',()=>{
 const s={...state({A:n([0,0,0]),B:n([100,0,0]),C:n([200,0,0]),D:n([100,0,0]),E:n([100,100,0])},[p('P1','A','B'),p('P2','B','C'),p('P3','D','E','B2')]),selectedNodeId:'B',modelRevision:9,sourceModel:{links:[{branchId:'B',targetBranchId:'B2',status:'unresolved',field:'HREF',reference:'B2'}]}};
 const x=extractConnectedSystem(s);assert.deepEqual(x.segments.map(v=>v.id),['P1','P2']);assert.deepEqual(Object.keys(x.nodes),['A','B','C']);const input=buildSketchAnalysisInput(s,'CONNECTED_SELECTION');
 assert.equal(input.geometry.summary.sourceModelRevision,9);assert.equal(input.settings.sourceDiagnostics.length,1);assert.equal(s.segments.length,3);
});

import {makeRevolvedProfile,validateRevolvedProfile} from '../src/sketcher/commands/authoredRevolvedProfile.js';
test('analytical section geometry witness: closed measured profile persists; reject crossing or unsupported shape',()=>{
 const seg={properties:{type:'CAP'}},profile=makeRevolvedProfile(seg,20,'Analytical geometry witness, not catalogue','0,0\n10,0\n5,20\n0,20\n0,0',32);
 assert.ok(profile);assert.ok(validateRevolvedProfile(JSON.parse(JSON.stringify(profile))));assert.equal(makeRevolvedProfile(seg,20,'witness','0,0\n10,20\n10,0\n0,20\n0,0',32),null);assert.equal(makeRevolvedProfile({...seg,properties:{type:'TEE'}},20,'witness','0,0\n10,0\n5,20\n0,20\n0,0',32),null);
});
test('uniform pipe support split conserves declared mass and nested weight',()=>{
 const s=state({A:n([0,0,0]),B:n([100,0,0]),S:{...n([30,0,0]),meta:{sourceBranchId:'B',sourceSupportRecords:['R']}}},[{...p('P','A','B'),properties:{type:'PIPE',sourceBranchId:'B',massKg:10,componentWeight_kg:10,component:{componentWeight_kg:10}}}]);
 const t=attachSourceSupports(s,[{nodeId:'S',segmentId:'P'}],0).transaction;assert.ok(t);assert.equal(t.segments.reduce((a,b)=>a+b.properties.massKg,0),10);assert.equal(t.segments.reduce((a,b)=>a+b.properties.component.componentWeight_kg,0),10);assert.equal(t.segments[0].properties.massKg,3);
});
