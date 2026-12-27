import test from 'node:test';import assert from 'node:assert/strict';
import {boundedNodeCandidates,boundedSegmentCandidates} from '../src/sketcher/viewport/labelCandidates.js';
import {limitViewportLabels} from '../src/sketcher/viewport/labelBudget.js';
import {createLabelRasterCache} from '../src/sketcher/viewport/labelRasterCache.js';
import {reusePipeRenderEntries,entryLayout,entryDirtySlots} from '../src/sketcher/viewport/renderIndex.js';
import {updateSpatialChunks} from '../src/sketcher/viewport/spatialRenderChunks.js';
import {projectPipeChunkNodes} from '../src/sketcher/viewport/pipeChunkNodes.js';
import {exactNodeBounds} from '../src/sketcher/viewport/nodeBounds.js';
import {recordNodeChanges,nodeTransitionInfo} from '../src/sketcher/commands/nodeChanges.js';
import {cachedNodeCount} from '../src/sketcher/viewport/localSelection.js';
import {branchIndex} from '../src/sketcher/modelBranchIndex.js';
import {createInstanceAabbIndex,rayHitsBounds} from '../src/sketcher/viewport/instanceAabbIndex.js';
test('SK19 bounded labels exactly match original ordering, priority, zero/unlimited and all cap combinations',()=>{
 const nodes=Object.fromEntries(Array.from({length:51},(_,i)=>['N'+i,{pos:[i,0,0]}])),segments=Array.from({length:50},(_,i)=>({id:'S'+i})),byId=new Map(segments.map(s=>[s.id,s]));
 for(const limit of [0,1,2,3,4,7,50,51,99,100,101,200])for(const n of [null,'N0','N1','N49','N50','missing'])for(const s of [null,'S0','S1','S49','missing'])for(const [ns,ss] of [[nodes,segments],[{},segments],[nodes,[]]]){
  const ref=limitViewportLabels(Object.entries(ns),ss,n,s,limit),got=limitViewportLabels(boundedNodeCandidates(ns,n,limit),boundedSegmentCandidates(ss,s,id=>ss.length?byId.get(id):null,limit),n,s,limit);assert.deepEqual(got,ref);
 }
});
test('SK19 cap raster memory with immutable LRU; reuse identical keys; oversize not retained',()=>{
 const c=createLabelRasterCache({maxEntries:2,maxBytes:80});let n=0;const paint=()=>({width:4,height:2,tag:++n});
 const a=c.get('a',paint),b=c.get('b',paint);assert.equal(c.get('a',paint),a);c.get('c',paint);assert.notEqual(c.get('b',paint),b);assert.ok(c.stats().bytes<=80);const huge=c.get('huge',()=>({width:100,height:10}));assert.ok(huge.width===100);assert.equal(c.stats().entries,2);
});
const fixture=()=>({nodes:Object.fromEntries(Array.from({length:9},(_,i)=>['N'+i,{pos:[i*100,0,0],meta:{sourceBranchId:'A'}}])),segments:Array.from({length:8},(_,i)=>({id:'P'+i,startNode:'N'+i,endNode:'N'+(i+1),radius:40,fitting:false,unknownOD:false}))});
test('SK19 color-only pipe updates keep exact stable slot and chunk node projection; topology change forces rebuild',()=>{
 const s=fixture(),base=s.segments,one=base.map((e,i)=>i===3?{...e,unknownOD:true}:e),p=reusePipeRenderEntries(base,one);assert.equal(entryLayout(base),entryLayout(p));assert.deepEqual(entryDirtySlots(base,p),[3]);assert.equal(p[0],base[0]);
 const pos=e=>s.nodes[e.startNode].pos,part=updateSpatialChunks(base,pos,2,null),proj=projectPipeChunkNodes(part.chunks,s.nodes,null),next=updateSpatialChunks(p,pos,2,part),nextProj=projectPipeChunkNodes(next.chunks,s.nodes,proj);
 assert.equal(nextProj.projections,proj.projections);assert.equal(nextProj.byNode,proj.byNode);assert.equal(next.chunks[0],part.chunks[0]);assert.equal(next.chunks[1][1].unknownOD,true);
 const radius=reusePipeRenderEntries(p,p.map((e,i)=>i===3?{...e,radius:88}:e));assert.deepEqual(entryDirtySlots(p,radius),[3]);
 const broken=reusePipeRenderEntries(radius,radius.map((e,i)=>i===3?{...e,endNode:'N8'}:e));assert.notEqual(entryLayout(radius),entryLayout(broken));assert.equal(entryDirtySlots(radius,broken),null);
 const moved=recordNodeChanges(s.nodes,{...s.nodes,N3:{...s.nodes.N3,pos:[1,2,3]}},['N3']);const upd=projectPipeChunkNodes(next.chunks,moved,nextProj);for(const idx of nextProj.byNode.get('N3'))assert.deepEqual(upd.projections[idx].N3.pos,[1,2,3]);
});
test('SK19 exact cached bounds handle all extremum owners, contraction, expansion, deletion and unknown transitions',()=>{
 const nodes={A:{pos:[0,0,0]},B:{pos:[0,3,4]},C:{pos:[10,2,1]},D:{pos:[5,1,2]}};
 const verify=(n,prev)=>{const x=exactNodeBounds(n,prev),v=Object.values(n);for(let k=0;k<3;k++){assert.equal(x.lo[k],Math.min(...v.map(r=>r.pos[k])));assert.equal(x.hi[k],Math.max(...v.map(r=>r.pos[k])));}return x;};
 const x=verify(nodes);assert.equal(exactNodeBounds(nodes),x);
 const n1=recordNodeChanges(nodes,{...nodes,A:{pos:[2,0,0]}},['A']);verify(n1,nodes);
 const n2=recordNodeChanges(n1,{...n1,B:{pos:[3,3,4]}},['B']);verify(n2,n1);
 const n3=recordNodeChanges(n2,{...n2,D:{pos:[20,-5,0]}},['D']);verify(n3,n2);
 const {D,...rest}=n3;const n4=recordNodeChanges(n3,rest,['D']);verify(n4,n3);verify({A:{pos:[-200,200,800]}},n4);
 verify({},n4);
});
test('SK19 branch memberships survive structured-clone Undo identity, invalidate actual branch transfer and node deletion',()=>{
 const s=fixture(),source={branches:[{id:'A'},{id:'B'}]},a=branchIndex(s.nodes,s.segments,source);assert.equal(cachedNodeCount(s.nodes),9);
 const n=recordNodeChanges(s.nodes,{...s.nodes,N0:structuredClone({...s.nodes.N0,pos:[1,2,3]})},['N0']);assert.equal(nodeTransitionInfo(n).membershipStable,true);assert.equal(branchIndex(n,s.segments,source),a);assert.equal(cachedNodeCount(n),9);
 const nn=recordNodeChanges(n,{...n,N0:{...n.N0,meta:{sourceBranchId:'B',sourceBranchIds:['A','B']}}},['N0']);assert.equal(nodeTransitionInfo(nn).membershipStable,false);assert.notEqual(branchIndex(nn,s.segments,source),a);assert.ok(branchIndex(nn,s.segments,source).get('B').nodeIds.has('N0'));
 const {N0,...rest}=nn;const del=recordNodeChanges(nn,rest,['N0']);assert.equal(cachedNodeCount(del),8);
});
test('SK19 AABB hierarchy exact candidate set versus brute after nulls and refits',()=>{
 const boxes=Array.from({length:1024},(_,i)=>i%17===0?null:[i%32,Math.floor(i/32),0,i%32+.8,Math.floor(i/32)+.8,1]);const index=createInstanceAabbIndex(boxes);
 const check=()=>{for(let i=0;i<70;i++){const o=[(i*7)%33-.1,(i*11)%33+.2,2],dir=[0,0,-1];assert.deepEqual(index.query(o,dir).sort((a,b)=>a-b),boxes.flatMap((b,j)=>rayHitsBounds(o,dir,b)?[j]:[]));}};check();const updates=[[1,[0,0,0,4,4,1]],[40,null],[0,[8,8,0,9,9,1]]];for(const [i,b] of updates)boxes[i]=b;index.refitMany(updates);check();
});

test('SK19 support and legacy fitting render membership stays exact across free node moves, support/fitting toggles and deleted owners',async()=>{
 const {supportMembership}=await import('../src/sketcher/viewport/supportSymbols.js'),{legacyFittingEntries}=await import('../src/sketcher/viewport/renderIndex.js');
 const nodes={A:{pos:[0,0,0],type:'anchor'},B:{pos:[1,0,0],type:'free'},C:{pos:[2,0,0],type:'elbow'}};
 const sup=supportMembership(nodes),fit=legacyFittingEntries(nodes);
 const moved=recordNodeChanges(nodes,{...nodes,B:{...nodes.B,pos:[1,2,3]},C:{...nodes.C,pos:[2,2,3]}},['B','C']);const u=supportMembership(moved,sup),v=legacyFittingEntries(moved,fit);
 assert.equal(u.key,sup.key);assert.deepEqual(v.entries,[['C',moved.C]]);
 const newSupport=recordNodeChanges(moved,{...moved,B:{...moved.B,type:'guide'}},['B']);assert.equal(supportMembership(newSupport,u).key,supportMembership(newSupport).key);
 const {A,...rest}=newSupport;const deleted=recordNodeChanges(newSupport,rest,['A']);assert.equal(supportMembership(deleted,supportMembership(newSupport)).key,supportMembership(deleted).key);
 const tee=recordNodeChanges(deleted,{...deleted,C:{...deleted.C,type:'tee',meta:{catalogueTeeGroup:{id:'T'}}}},['C']);assert.deepEqual(legacyFittingEntries(tee,legacyFittingEntries(deleted)).entries,[]);
});
