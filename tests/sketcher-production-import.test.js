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

import {resolveNormalizedFlange,numericNps} from '../src/sketcher/masterDb/normalizedFlangeLookup.js';
import {refreshInstanceIndex,indexedInstanceRaycast} from '../src/sketcher/viewport/instancePicking.js';
import * as THREE from 'three';
test('actual normalized PCD catalogue exact lookup and provenance across 30 unique rows',()=>{
 const flanges=JSON.parse(readFileSync(new URL('../src/vendors/pcd/data/normalized/flanges.json',import.meta.url),'utf8'));
 const rtjFlanges=JSON.parse(readFileSync(new URL('../src/vendors/pcd/data/normalized/flanges-rtj-expanded.json',import.meta.url),'utf8'));
 const catalog={flanges,rtjFlanges},all=[...flanges.rows,...rtjFlanges.rows];
 const keys=new Map();for(const r of all){const key=[r.subtype,numericNps(r.nps),r.classRating,r.facing].join('|');keys.set(key,(keys.get(key)||0)+1);}
 const sample=all.filter(r=>r.dataStatus==='READY'&&keys.get([r.subtype,numericNps(r.nps),r.classRating,r.facing].join('|'))===1);
 assert.ok(sample.length>=30);const selected=[...sample.filter(r=>r.facing==='RF'&&r.subtype==='WN').slice(0,15),...sample.filter(r=>r.facing==='RTJ'&&r.subtype==='WN').slice(0,15)];
 assert.equal(selected.length,30);
 for(const r of selected){const q={componentType:'FLANGE_'+r.subtype,nps:numericNps(r.nps),rating:Number(r.classRating),facing:r.facing};const hit=resolveNormalizedFlange(q,catalog);assert.ok(hit);assert.equal(hit.row.rawCatalogueRow.id,r.id);assert.equal(hit.row.rawCatalogueRow.flangeOdMm,r.flangeOdMm);assert.equal(hit.row.thickness_mm,r.flangeThicknessMm);assert.ok(hit.source.includes(r.source));}
 assert.equal(resolveNormalizedFlange({componentType:'FLANGE_WN',nps:4,rating:300,facing:'not-real'},catalog),null);
 assert.equal(numericNps('1+1/2'),1.5);
});
test('actual ASIM node instances indexed raycast matches native Three before and after refit',()=>{
 const data=JSON.parse(readFileSync(new URL('../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',import.meta.url),'utf8')),g=stagedToSketch(data),points=Object.values(g.nodes).map(n=>n.pos);
 const mesh=new THREE.InstancedMesh(new THREE.SphereGeometry(50,8,6),new THREE.MeshBasicMaterial(),points.length),m=new THREE.Matrix4();
 points.forEach((p,i)=>mesh.setMatrixAt(i,m.makeTranslation(...p)));mesh.updateMatrixWorld(true);mesh.computeBoundingSphere();refreshInstanceIndex(mesh,[],true);
 const verify=(p)=>{const origin=new THREE.Vector3(p[0]-500,p[1],p[2]),ray=new THREE.Raycaster(origin,new THREE.Vector3(1,0,0),0,1000),a=[],b=[];mesh.raycast(ray,a);indexedInstanceRaycast.call(mesh,ray,b);
   const compare=hits=>hits.map(x=>[x.instanceId,Math.round(x.distance*1e6)/1e6]).sort((x,y)=>x[0]-y[0]||x[1]-y[1]);assert.deepEqual(compare(b),compare(a));};
 for(let i=0;i<10;i++)verify(points[i*37]);
 const moved=points[0].map((v,i)=>i===1?v+1000000:v);mesh.setMatrixAt(0,m.makeTranslation(...moved));mesh.computeBoundingSphere();refreshInstanceIndex(mesh,[0],false);verify(moved);verify(points[0]);
 mesh.geometry.dispose();mesh.material.dispose();mesh.dispose();
});

test('source-backed WN flange placement uses full length and explicit direction',()=>{
 const flanges=JSON.parse(readFileSync(new URL('../src/vendors/pcd/data/normalized/flanges.json',import.meta.url),'utf8'));
 const rtjFlanges=JSON.parse(readFileSync(new URL('../src/vendors/pcd/data/normalized/flanges-rtj-expanded.json',import.meta.url),'utf8'));
 const result=resolveNormalizedFlange({componentType:'FLANGE_WN',nps:4,rating:300,facing:'RF'},{flanges,rtjFlanges});
 const env=result.row.weldNeckEnvelope;assert.equal(env.length,84);assert.equal(env.thickness,30.2);assert.equal(env.od,255);assert.equal(env.hub,146);assert.equal(env.weld,114.3);
 const state={nodes:{a:{pos:[0,0,0]},b:{pos:[1000,0,0]}},segments:[{id:'p',startNode:'a',endNode:'b',properties:{type:'PIPE',nps:4,bore:100}}]};
 assert.equal(placeCatalogueInline(state,'p',result,.5),null);
 for(const direction of ['start','end']){const out=placeCatalogueInline(state,'p',result,.5,direction),s=out.segments[1];
 assert.equal(s.properties.flangeFacePort,direction);assert.equal(s.properties.componentLengthBasis,'CATALOGUE_WN_LENGTH');assert.ok(Math.abs(out.nodes[s.endNode].pos[0]-out.nodes[s.startNode].pos[0]-84)<1e-9);assert.ok(Math.abs(out.segments.reduce((a,b)=>a+b.length,0)-1000)<1e-9);}
});

import {branchIndex,scopedGraph,branchSelection} from '../src/sketcher/modelBranchIndex.js';
test('ASIM branch isolation preserves source graph and exact shared endpoints',()=>{
 const data=JSON.parse(readFileSync(new URL('../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',import.meta.url),'utf8'));
 const g=stagedToSketch(data),index=branchIndex(g.nodes,g.segments,g.sourceModel);
 assert.equal(index.size,276);
 const original=JSON.stringify({nodes:g.nodes,segments:g.segments});
 for(const [id,b] of index){
   const scoped=scopedGraph(g.nodes,g.segments,g.sourceModel,id),selected=branchSelection(index,id);
   assert.deepEqual(scoped.segments.map(s=>s.id),g.segments.filter(s=>s.properties?.sourceBranchId===id).map(s=>s.id));
   assert.ok(scoped.segments.every(s=>scoped.nodes[s.startNode]===g.nodes[s.startNode]&&scoped.nodes[s.endNode]===g.nodes[s.endNode]));
   assert.deepEqual(new Set(selected.nodes),new Set(Object.keys(scoped.nodes)));
   assert.equal(selected.segments.length,b.segmentIds.size);
 }
 assert.equal(JSON.stringify({nodes:g.nodes,segments:g.segments}),original);
 assert.equal(scopedGraph(g.nodes,g.segments,g.sourceModel,null).nodes,g.nodes);
 assert.equal(scopedGraph(g.nodes,g.segments,g.sourceModel,null).segments,g.segments);
 assert.equal(branchSelection(index,'not-a-source-branch'),null);
});

import {previewTransform,commitTransform} from '../src/sketcher/commands/transformPreview.js';
import {scopeAfterTool} from '../src/sketcher/modelBranchIndex.js';
import {sketcherToCanonicalGeometry} from '../src/core/geometry/adapters/sketcherToCanonicalGeometry.js';
test('real ASIM transform preview is immutable and exactly committed or discarded on stale selection',()=>{
 const data=JSON.parse(readFileSync(new URL('../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',import.meta.url),'utf8'));
 const g=stagedToSketch(data),index=branchIndex(g.nodes,g.segments,g.sourceModel);
 let exercised=0;
 for(const b of [...index.values()].filter(b=>b.segmentIds.size).slice(0,20)){
   const state={...g,selectedItems:branchSelection(index,b.id),history:{past:[],future:[]}};
   const old=state.nodes, p=previewTransform(state,{kind:'translate',delta:[10,-20,30]});
   assert.ok(p);assert.equal(state.nodes,old);
   assert.equal(p.result.nodes,undefined,'translation preview must not allocate full graph');
   assert.deepEqual(Object.keys(p.result.changedNodes).sort(),Object.keys(p.result.patch.nodePatch).sort());
   for(const id of Object.keys(p.result.patch.nodePatch))assert.deepEqual(p.result.changedNodes[id].pos,old[id].pos.map((x,i)=>x+[10,-20,30][i]));
   const applied=commitTransform(state,p);assert.notEqual(applied.nodes,old);
   for(const id of Object.keys(old))if(p.result.changedNodes[id])assert.deepEqual(applied.nodes[id],p.result.changedNodes[id]);else assert.equal(applied.nodes[id],old[id]);
   assert.equal(applied.segments,undefined,'coordinate-only preview must retain segment array');
   assert.deepEqual(swapNodePatch(applied.nodes,applied.history.past[0]).nodes,old);
   assert.equal(commitTransform({...state,selectedItems:{nodes:[],segments:[]}},p),null);
   assert.equal(commitTransform({...state,nodes:{...old}},p),null);exercised++;
 }
 assert.equal(exercised,20);
 assert.equal(scopeAfterTool('B0','draw_pipe'),null);assert.equal(scopeAfterTool('B0','add_node'),null);assert.equal(scopeAfterTool('B0','select'),'B0');
 const view=scopedGraph(g.nodes,g.segments,g.sourceModel,'B0');assert.equal(scopedGraph(g.nodes,g.segments,g.sourceModel,'B0'),view);
});
test('straight pipe canonical length is derived from edited endpoints without modifying source component dimensions',()=>{
 const nodes={a:{pos:[0,0,0]},b:{pos:[300,400,0]},c:{pos:[300,400,84]}};
 const segments=[{id:'p',type:'PIPE',startNode:'a',endNode:'b',length:100},{id:'f',type:'FLANGE',startNode:'b',endNode:'c',length:84}];
 const c=sketcherToCanonicalGeometry(nodes,segments);assert.equal(c.segments[0].length,500);assert.equal(c.segments[1].length,84);assert.equal(segments[0].length,100);
});

test('branch index handles absent source and repeat lookup without mutation',()=>{const nodes={a:{pos:[0,0,0]}},segments=[];assert.equal(branchIndex(nodes,segments,undefined).size,0);assert.equal(branchIndex(nodes,segments,undefined),branchIndex(nodes,segments,undefined));assert.equal(scopedGraph(nodes,segments,undefined,'unknown').nodes,nodes);});

import {connectionIndex,incidentSegments,rigidSelectionClosure} from '../src/sketcher/commands/connectionIndex.js';
import {appendHistory,trimHistory} from '../src/sketcher/commands/historyRetention.js';
test('actual ASIM indexed incident membership agrees with complete scan and rigid closure',()=>{
 const data=JSON.parse(readFileSync(new URL('../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',import.meta.url),'utf8'));
 const g=stagedToSketch(data),idx=connectionIndex(g.segments);
 assert.equal(idx,connectionIndex(g.segments));
 const ids=Object.keys(g.nodes).filter(id=>idx.byNode.has(id)).slice(0,100);
 for(const id of ids){
   assert.deepEqual(new Set(incidentSegments(g.segments,new Set([id])).map(s=>s.id)),new Set(g.segments.filter(s=>s.startNode===id||s.endNode===id).map(s=>s.id)));
   const closure=rigidSelectionClosure(g,[id]);
   for(const seg of incidentSegments(g.segments,closure)){
     const type=String(seg.properties?.type??seg.type??'').toUpperCase();
     if(seg.properties?.componentLengthBasis||!['PIPE','TUBE'].includes(type))assert.ok(closure.has(seg.startNode)&&closure.has(seg.endNode));
   }
 }
 assert.equal(g.sourceModel.links.filter(l=>l.status==='coordinate-or-port-mismatch'&&l.targetBranchId&&l.sourcePortCoordinate?.length===3).length,228);
});
test('history retention trims oldest operations, unlimited remains previous behavior',()=>{
 let past=[];for(let i=0;i<100;i++)past=appendHistory(past,i,20);
 assert.deepEqual(past,Array.from({length:20},(_,i)=>i+80));
 assert.equal(appendHistory(past,100,null).length,21);assert.deepEqual(trimHistory(past,2),[98,99]);
});

import {localRenderPoint} from '../src/sketcher/viewport/localRenderOrigin.js';
import {elbowRenderPose,sourceOrientationFrame} from '../src/sketcher/adapters/sourcePhysicalEvidence.js';
test('ASIM source physical elbows, explicit support orientation and local-origin precision',()=>{
 const raw=JSON.parse(readFileSync(new URL('../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',import.meta.url),'utf8'));
 const g=stagedToSketch(raw),arcs=g.segments.filter(s=>s.properties?.sourceElbowArc);
 assert.ok(arcs.length>0);const origin=g.nodes[arcs[0].startNode].pos;
 for(const s of arcs){
   const a=s.properties.sourceElbowArc,p=elbowRenderPose(s,g.nodes);
   assert.ok(p);for(const [pos,direction] of [[a.arrival,a.start],[a.departure,a.end]]){
     assert.ok(pos.every((v,i)=>Math.abs(v-(a.center[i]+a.radius*direction[i]))<1e-5));
   }
   assert.equal(a.od,s.properties.od_mm);
 }
 const allSupports=Object.values(g.nodes).flatMap(n=>n.meta?.sourceSupportEvidence??[]);
 assert.equal(allSupports.length,1331);assert.ok(allSupports.some(s=>s.frame));assert.equal(sourceOrientationFrame('uninterpreted'),null);
 for(const n of Object.values(g.nodes)){const q=localRenderPoint(n.pos,origin);assert.ok(q.every((v,i)=>Math.abs(v+origin[i]-n.pos[i])<1e-7));}
});
test('ASIM local-origin indexed instance picking retains native world-space result',()=>{
 const raw=JSON.parse(readFileSync(new URL('../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',import.meta.url),'utf8'));
 const g=stagedToSketch(raw),points=Object.values(g.nodes).slice(0,100).map(n=>n.pos),origin=points[0];
 const mesh=new THREE.InstancedMesh(new THREE.SphereGeometry(30,8,6),new THREE.MeshBasicMaterial(),points.length),m=new THREE.Matrix4();
 mesh.position.set(...origin);points.forEach((p,i)=>mesh.setMatrixAt(i,m.makeTranslation(...localRenderPoint(p,origin))));mesh.updateMatrixWorld(true);mesh.computeBoundingSphere();refreshInstanceIndex(mesh,[],true);
 for(const p of points.slice(0,20)){const ray=new THREE.Raycaster(new THREE.Vector3(p[0]-200,p[1],p[2]),new THREE.Vector3(1,0,0),0,400),a=[],b=[];mesh.raycast(ray,a);indexedInstanceRaycast.call(mesh,ray,b);assert.deepEqual(a.map(h=>h.instanceId).sort(),b.map(h=>h.instanceId).sort());assert.ok(a.length>0);}
});

import {previewOffsetReroute} from '../src/sketcher/commands/offsetReroute.js';
import {swapGraphPatch} from '../src/sketcher/commands/graphPatchHistory.js';
test('ASIM fixed-port offset reroute is sparse, reversible and source-derived',()=>{
 const raw=JSON.parse(readFileSync(new URL('../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',import.meta.url),'utf8'));
 const g=stagedToSketch(raw),pipes=g.segments.filter(s=>s.properties.type==='PIPE'&&Math.hypot(...g.nodes[s.startNode].pos.map((v,i)=>v-g.nodes[s.endNode].pos[i]))>10).slice(0,20);
 assert.equal(pipes.length,20);
 for(const s of pipes){
   const a=g.nodes[s.startNode].pos,b=g.nodes[s.endNode].pos,L=Math.hypot(...a.map((v,i)=>v-b[i])),axis='XYZ'[[0,1,2].sort((i,j)=>Math.abs(b[i]-a[i])-Math.abs(b[j]-a[j]))[0]];
   const state={...g,selectedSegmentId:s.id,selectedItems:{nodes:[],segments:[]},history:{past:[],future:[]}};
   const p=previewOffsetReroute(state,{segmentId:s.id,axis,offset:L/5,lead:L/4,tail:L/4});assert.ok(p);
   assert.ok(Math.abs(p.newLength-(L+2*L/5))<1e-6*Math.max(1,L));
   const next=commitTransform(state,p);assert.equal(next.segments.length,g.segments.length+4);
   assert.equal(next.nodes[s.startNode],g.nodes[s.startNode]);assert.equal(next.nodes[s.endNode],g.nodes[s.endNode]);
   const restored=swapGraphPatch(next.nodes,next.segments,p.result.patch);assert.deepEqual(restored.nodes,g.nodes);assert.deepEqual(restored.segments,g.segments);
   const redo=swapGraphPatch(restored.nodes,restored.segments,restored.inverse);assert.deepEqual(redo.nodes,next.nodes);assert.deepEqual(redo.segments,next.segments);
 }
});
test('ASIM rigid elbow rotation retains physical frame with exact mixed history',()=>{
 const raw=JSON.parse(readFileSync(new URL('../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',import.meta.url),'utf8'));
 const g=stagedToSketch(raw),elbows=g.segments.filter(s=>s.properties.sourceElbowArc).slice(0,20);
 for(const s of elbows){
  const state={...g,selectedSegmentId:s.id,selectedItems:{nodes:[],segments:[]},history:{past:[],future:[]}};
  const p=previewTransform(state,{kind:'rotate',axis:'Z',angle:90,pivot:g.nodes[s.startNode].pos,preserveRigid:true});assert.ok(p?.result.patch.segmentReplacements);
  const next=commitTransform(state,p),changed=next.segments.find(x=>x.id===s.id),pose=elbowRenderPose(changed,next.nodes);assert.ok(pose);
  assert.equal(pose.radius,s.properties.sourceElbowArc.radius);assert.equal(pose.od,s.properties.sourceElbowArc.od);
  for(const [id,d] of [[s.startNode,pose.start],[s.endNode,pose.end]])assert.ok(next.nodes[id].pos.every((v,i)=>Math.abs(v-pose.center[i]-pose.radius*d[i])<1e-5));
  const undo=swapGraphPatch(next.nodes,next.segments,p.result.patch);assert.deepEqual(undo.nodes,g.nodes);assert.deepEqual(undo.segments,g.segments);
 }
});

import {knownNodeChanges} from '../src/sketcher/commands/nodeChanges.js';
import {updateSegmentTransaction,inlineInsertionTransaction} from '../src/sketcher/commands/segmentTransactions.js';
import {validateNativeSketch} from '../src/sketcher/adapters/nativeSketchFile.js';
test('R5 exact dirty transitions and sparse segment history on real ASIM',()=>{
 const source=JSON.parse(readFileSync(new URL('../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',import.meta.url),'utf8')),g=stagedToSketch(source);
 const original=g.nodes;let nodes=original;
 for(const seg of g.segments.slice(0,100)){
   const state={...g,nodes,selectedItems:{nodes:[],segments:[seg.id]}},out=translateSelectedNodes(state,[10,20,30]);
   const expected=[...new Set([seg.startNode,seg.endNode])];
   assert.deepEqual(knownNodeChanges(nodes,out.nodes),expected);
   assert.deepEqual(new Set(changedNodePositions(nodes,out.nodes)),new Set(expected));
   const inverse=swapNodePatch(out.nodes,out.patch);assert.deepEqual(inverse.nodes,nodes);
   assert.deepEqual(new Set(knownNodeChanges(out.nodes,inverse.nodes)),new Set(expected));
   nodes=out.nodes;
 }
 assert.equal(knownNodeChanges(original,nodes),null);
 const state={...g,history:{past:[],future:[]}},s=g.segments[0],next=updateSegmentTransaction(state,s.id,{properties:{...s.properties,reviewNote:'engineering edit'}});
 assert.ok(next);assert.equal(next.history.past.length,1);assert.equal(next.segments[1],g.segments[1]);
 assert.equal(updateSegmentTransaction(state,s.id,{startNode:'absent'}),null);
 const undone=swapGraphPatch(g.nodes,next.segments,next.history.past[0]);assert.equal(undone.nodes,g.nodes);assert.deepEqual(undone.segments,g.segments);
 for(const link of g.sourceModel.links.filter(l=>l.status==='exact')){assert.equal(link.canonicalSourceNode,link.canonicalTargetNode);assert.ok(g.nodes[link.canonicalSourceNode]);}
 assert.deepEqual(validateNativeSketch({nodes:g.nodes,segments:g.segments}),{});
 assert.throws(()=>validateNativeSketch({nodes:g.nodes,segments:[...g.segments,g.segments[0]]}),/duplicate/);
 assert.throws(()=>validateNativeSketch({nodes:g.nodes,segments:[{...s,startNode:'absent'}]}),/endpoint/);
});
test('catalogue insert records sparse reversible topology on actual normalized flange',()=>{
 const flanges=JSON.parse(readFileSync(new URL('../src/vendors/pcd/data/normalized/flanges.json',import.meta.url),'utf8'));
 const rtjFlanges=JSON.parse(readFileSync(new URL('../src/vendors/pcd/data/normalized/flanges-rtj-expanded.json',import.meta.url),'utf8'));
 const hit=resolveNormalizedFlange({componentType:'FLANGE_WN',nps:4,rating:300,facing:'RF'},{flanges,rtjFlanges});
 const state={nodes:{a:{pos:[0,0,0]},b:{pos:[1000,0,0]}},segments:[{id:'p',startNode:'a',endNode:'b',properties:{type:'PIPE',nps:4,bore:100}}],history:{past:[],future:[]}};
 const placed=placeCatalogueInline(state,'p',hit,.5,'start'),tx=inlineInsertionTransaction(state,'p',placed);
 assert.ok(tx);assert.equal(Object.keys(tx.history.past[0].nodePatch).length,2);
 const undo=swapGraphPatch(tx.nodes,tx.segments,tx.history.past[0]);assert.deepEqual(undo.nodes,state.nodes);assert.deepEqual(undo.segments,state.segments);
 const redo=swapGraphPatch(undo.nodes,undo.segments,undo.inverse);assert.deepEqual(redo.nodes,tx.nodes);assert.deepEqual(redo.segments,tx.segments);
});

import {changedColorSlots} from '../src/sketcher/viewport/colorSlots.js';
import {resolveNormalizedComponent} from '../src/sketcher/masterDb/normalizedComponentLookup.js';
test('selection delta writes only changed instance slots',()=>{const index=new Map([['a',0],['b',1],['c',2]]);assert.deepEqual(changedColorSlots(index,new Set(['a','b']),new Set(['b','c'])),[0,2]);assert.deepEqual(changedColorSlots(index,new Set(['b']),new Set(['b'])),[]);});
test('actual upstream normalized component data across five families',()=>{
 let cases=0;
 for(const type of ['PIPE','ELBOW_90','TEE_STRAIGHT','CAP','VALVE_GATE']){
  const dataset=JSON.parse(readFileSync(new URL('../src/sketcher/masterDb/data/'+type+'.json',import.meta.url),'utf8'));
  const keys=new Map();for(const r of dataset.rows){const key=[numericNps(r.nps),r.schedule,r.classRating,r.facing].join('|');keys.set(key,(keys.get(key)||0)+1);}
  const selected=dataset.rows.filter(r=>keys.get([numericNps(r.nps),r.schedule,r.classRating,r.facing].join('|'))===1).slice(0,6);assert.equal(selected.length,6);
  for(const r of selected){const q={componentType:type,nps:numericNps(r.nps),schedule:r.schedule,rating:r.classRating,facing:r.facing},hit=resolveNormalizedComponent(q,dataset);assert.ok(hit);assert.equal(hit.row.rawCatalogueRow.id,r.id);assert.equal(hit.source,r.source+' @ '+dataset.upstreamCommit.slice(0,8));cases++;}
 }
 assert.equal(cases,30);
});

test('actual ASIM source support function and explicit mismatch port evidence',()=>{
 const source=JSON.parse(readFileSync(new URL('../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',import.meta.url),'utf8')),g=stagedToSketch(source);
 const supports=Object.values(g.nodes).flatMap(n=>n.meta?.sourceSupportEvidence||[]);
 assert.equal(supports.length,1331);
 assert.equal(supports.filter(x=>x.sourceType==='REST').length,769);
 assert.equal(supports.filter(x=>x.sourceType==='GUIDE').length,136);
 assert.equal(supports.filter(x=>x.sourceType==='LINESTOP').length,46);
 assert.equal(supports.filter(x=>x.sourceType==null).length,378);
 assert.ok(supports.every(x=>x.restraintAssignment==='UNRESOLVED_SOURCE_FUNCTION'));
 const links=g.sourceModel.links.filter(l=>l.status==='coordinate-or-port-mismatch');
 assert.equal(links.length,228);
 for(const l of links)for(const port of l.nearestReferencedPorts||[]){
   assert.ok(g.nodes[port.canonicalId]);
   assert.equal(port.distanceMm,Math.hypot(...port.pos.map((v,i)=>v-l.sourcePortCoordinate[i])));
 }
});
test('coordinate-only branch membership index remains identical and scoped positions update',()=>{
 const source=JSON.parse(readFileSync(new URL('../benchmarks/ATTRIBUTE-AML_ASIM-1835_managed_stage_enriched_stage.json',import.meta.url),'utf8')),g=stagedToSketch(source);
 const index=branchIndex(g.nodes,g.segments,g.sourceModel),b=[...index.values()].find(x=>x.segmentIds.size);
 const moved=translateSelectedNodes({...g,selectedItems:branchSelection(index,b.id)},[1,2,3]);
 assert.equal(branchIndex(moved.nodes,g.segments,g.sourceModel),index);
 const scope=scopedGraph(moved.nodes,g.segments,g.sourceModel,b.id);
 for(const id of b.nodeIds)assert.equal(scope.nodes[id],moved.nodes[id]);
});
