import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stagedToSketch} from '../src/sketcher/adapters/stagedToSketch.js';
import {clipDepth} from '../src/sketcher/viewport/viewportMath.js';
import {placeCatalogueInline} from '../src/sketcher/commands/placeCatalogueInline.js';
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

test('near-plane crossing is retained and wholly clipped segment excluded',()=>{assert.deepEqual(clipDepth([0,0,-2,1],[0,0,0,1]),[[0,0,-1,1],[0,0,0,1]]);assert.equal(clipDepth([0,0,-3,1],[0,0,-2,1]),null);});
test('catalogue inline insertion conserves run length and refuses wrong size',()=>{const s={nodes:{a:{pos:[0,0,0]},b:{pos:[1000,0,0]}},segments:[{id:'p',startNode:'a',endNode:'b',properties:{type:'PIPE',nps:4,bore:100}}]};const r={query:{componentType:'FLANGE_WN',nps:4,rating:300},row:{dn:100,thickness_mm:30.2},source:'reference dimensions from existing PCD hand case'};const out=placeCatalogueInline(s,'p',r,.5);assert.equal(out.segments.length,3);const c=out.segments[1];assert.ok(Math.abs(out.nodes[c.endNode].pos[0]-out.nodes[c.startNode].pos[0]-30.2)<1e-9);assert.equal(placeCatalogueInline(s,'p',{...r,query:{...r.query,nps:8}},.5),null);assert.equal(s.segments.length,1);});

import {captureNodePatch,swapNodePatch,validNodeUpdate,translateSelectedNodes} from '../src/sketcher/commands/nodePatchHistory.js';
import {buildSegmentAdjacency,changedNodePositions,affectedSegmentSlots,nodeSlots} from '../src/sketcher/viewport/renderIndex.js';
test('ASIM sparse history, local pipe dirty slots and 100 reverse operations',()=>{
 const data=JSON.parse(readFileSync(new URL('../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',import.meta.url),'utf8'));
 const graph=stagedToSketch(data),original=graph.nodes,segments=graph.segments,adj=buildSegmentAdjacency(segments);
 const ids=[...adj.keys()].filter(id=>original[id]);assert.ok(ids.length>=100);
 let nodes=original;const history=[];
 for(let i=0;i<100;i++){
   const id=ids[i],old=nodes,delta=[i+1,-i-1,2],pos=old[id].pos.map((v,j)=>v+delta[j]);
   assert.ok(validNodeUpdate(old[id],{pos}));assert.equal(validNodeUpdate(old[id],{pos:[NaN,0,0]}),false);
   const patch=captureNodePatch(old,[id]);assert.equal(Object.keys(patch.nodePatch).length,1);history.push(patch);
   nodes={...nodes,[id]:{...nodes[id],pos}};
   assert.deepEqual(changedNodePositions(old,nodes),[id]);
   assert.deepEqual(affectedSegmentSlots(adj,[id]),segments.flatMap((s,j)=>s.startNode===id||s.endNode===id?[j]:[]));
   const entries=Object.entries(old),updated=Object.entries(nodes);assert.equal(nodeSlots(entries,updated).length,1);
 }
 const edited=nodes,future=[];
 while(history.length){const r=swapNodePatch(nodes,history.pop());nodes=r.nodes;future.push(r.inverse);}
 assert.deepEqual(nodes,original);
 while(future.length){const r=swapNodePatch(nodes,future.pop());nodes=r.nodes;history.push(r.inverse);}
 assert.deepEqual(nodes,edited);
 const s=segments[0],r=translateSelectedNodes({nodes:original,segments,selectedItems:{nodes:[],segments:[s.id]}},[12,0,-6]);
 assert.ok(r&&r.moved===new Set([s.startNode,s.endNode]).size);
 assert.deepEqual(swapNodePatch(r.nodes,r.patch).nodes,original);
 assert.deepEqual(r.boundaryIds,segments.filter(x=>[s.startNode,s.endNode].includes(x.startNode)!==[s.startNode,s.endNode].includes(x.endNode)).map(x=>x.id));
});

import {createInstanceAabbIndex,rayHitsBounds} from '../src/sketcher/viewport/instanceAabbIndex.js';
import {rotateSelectedNodes} from '../src/sketcher/commands/nodePatchHistory.js';
test('ASIM ray broad phase matches independent slab scan and refit',()=>{
 const source=JSON.parse(readFileSync(new URL('../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',import.meta.url),'utf8'));
 const g=stagedToSketch(source),points=Object.values(g.nodes).map(n=>n.pos),bounds=points.map(p=>[...p.map(x=>x-50),...p.map(x=>x+50)]);
 const index=createInstanceAabbIndex(bounds);
 for(let i=0;i<20;i++){
  const p=points[i*31],o=[p[0]-1000,p[1],p[2]],d=[1,0,0];
  const expected=bounds.flatMap((b,j)=>o[0]<=b[3]&&o[1]>=b[1]&&o[1]<=b[4]&&o[2]>=b[2]&&o[2]<=b[5]?[j]:[]);
  assert.deepEqual(index.query(o,d).sort((a,b)=>a-b),expected);
 }
 const newBox=bounds[0].map((v,i)=>i%3===1?v+10000000:v);index.refit(0,newBox);bounds[0]=newBox;
 const o=[newBox[0]-1000,(newBox[1]+newBox[4])/2,(newBox[2]+newBox[5])/2],d=[1,0,0];
 assert.ok(index.query(o,d).includes(0));assert.deepEqual(index.query(o,d).sort((a,b)=>a-b),bounds.flatMap((b,j)=>rayHitsBounds(o,d,b)?[j]:[]));
 assert.equal(g.summary.supportRecords,source.objects.flatMap(x=>x.children).filter(x=>x.type==='SUPPORT').length);
 assert.equal(Object.values(g.summary.supportTypeCounts).reduce((a,b)=>a+b,0),g.summary.supportRecords);
 assert.equal(Object.values(g.summary.linkStatuses).reduce((a,b)=>a+b,0),g.sourceModel.links.length);
});
test('ASIM group rotations preserve selected span and exact undo',()=>{
 const source=JSON.parse(readFileSync(new URL('../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',import.meta.url),'utf8'));
 const g=stagedToSketch(source);
 for(let i=0;i<20;i++){
  const s=g.segments[i*17],a=g.nodes[s.startNode].pos,b=g.nodes[s.endNode].pos;
  const out=rotateSelectedNodes({...g,selectedItems:{nodes:[],segments:[s.id]}},'Z',90,a);
  assert.ok(out);const v=out.nodes[s.endNode].pos;
  assert.ok(Math.abs(v[0]-(a[0]-(b[1]-a[1])))<1e-7);
  assert.ok(Math.abs(v[1]-(a[1]+b[0]-a[0]))<1e-7);
  assert.equal(v[2],b[2]);assert.deepEqual(swapNodePatch(out.nodes,out.patch).nodes,g.nodes);
 }
});
