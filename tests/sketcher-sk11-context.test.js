import test from 'node:test';import assert from 'node:assert/strict';
import {contextEditReceipt,currentContextEdit,previewContextExact,applyContextExact,movedBeyondClick} from '../src/sketcher/commands/contextExactEdit.js';
const model=()=>({interactionMode:'edit',activeTool:'select',modelRevision:4,interactionEpoch:2,selectedNodeId:null,selectedSegmentId:'P',selectedItems:{nodes:[],segments:[]},nodes:{A:{pos:[0,0,0],type:'free'},B:{pos:[5000,0,0],type:'free'},C:{pos:[10000,0,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE'}},{id:'Q',startNode:'B',endNode:'C',properties:{type:'PIPE'}}],history:{past:[],future:[]}});
test('click vs graphical drag threshold preserves click-only geometry',()=>{
 assert.equal(movedBeyondClick([100,100],{clientX:100,clientY:100}),false);
 assert.equal(movedBeyondClick([100,100],{clientX:101,clientY:102}),false);
 assert.equal(movedBeyondClick([100,100],{clientX:103,clientY:100}),true);
 assert.equal(movedBeyondClick([100,100],{}),false);
});
test('exact split from either datum requires matching reviewed preview; stale changes refused',()=>{
 const s=model(),r=contextEditReceipt(s,'split','P'),f={distance:'2000',datum:'end'},p=previewContextExact(s,r,f);
 assert.deepEqual(p.position,[3000,0,0]);
 assert.equal(applyContextExact(s,r,f),null);
 assert.equal(applyContextExact(s,r,{...f,distance:'2100'},p),null);
 assert.equal(applyContextExact({...s,modelRevision:5},r,f,p),null);
 const tx=applyContextExact(s,r,f,p);assert.ok(tx);assert.equal(tx.next.segments.length,3);assert.deepEqual(tx.next.nodes[tx.next.selectedNodeId].pos,[3000,0,0]);
 assert.equal(tx.next.history.past.length,1);
});
test('exact length move uses selected endpoint and refuses unsupported rigid/stale/invalid',()=>{
 const s=model(),r=contextEditReceipt(s,'resize','P');assert.ok(r);
 const tx=applyContextExact(s,r,{length:'4200',fixed:'start'});assert.deepEqual(tx.next.nodes.B.pos,[4200,0,0]);assert.deepEqual(tx.next.nodes.A.pos,[0,0,0]);assert.deepEqual(tx.next.nodes.C.pos,[10000,0,0]);assert.equal(tx.next.history.past.length,1);
 assert.equal(applyContextExact(s,r,{length:'0',fixed:'start'}),null);
 assert.equal(applyContextExact({...s,interactionMode:'view'},r,{length:'4200',fixed:'start'}),null);
 assert.equal(contextEditReceipt({...s,segments:[{...s.segments[0],properties:{type:'FLANGE'}},s.segments[1]]},'resize','P'),null);
});
test('exact node XYZ matches one atomic rigid-preserving translation; selection and epoch bind',()=>{
 const s={...model(),selectedNodeId:'B',selectedSegmentId:null},r=contextEditReceipt(s,'move','B');
 const tx=applyContextExact(s,r,{xyz:'4000, 300, 20'});assert.deepEqual(tx.next.nodes.B.pos,[4000,300,20]);assert.deepEqual(tx.next.nodes.A.pos,[0,0,0]);assert.equal(tx.next.history.past.length,1);
 assert.equal(applyContextExact(s,r,{xyz:'1,2'}),null);assert.equal(currentContextEdit({...s,selectedNodeId:'A'},r),false);assert.equal(currentContextEdit({...s,interactionEpoch:3},r),false);
});
test('offset reroute keeps endpoints and requires review on same fields; exact five legs',()=>{
 const s=model(),r=contextEditReceipt(s,'reroute','P'),f={axis:'Y',offset:'750',lead:'1000',tail:'1000'},p=previewContextExact(s,r,f);
 assert.equal(p.newLength,6500);assert.equal(applyContextExact(s,r,f),null);assert.equal(applyContextExact(s,r,{...f,offset:'800'},p),null);
 const tx=applyContextExact(s,r,f,p);assert.equal(tx.next.segments.length,6);assert.deepEqual(tx.next.nodes.A.pos,[0,0,0]);assert.deepEqual(tx.next.nodes.B.pos,[5000,0,0]);assert.equal(tx.next.history.past.length,1);
 assert.equal(previewContextExact(s,r,{...f,axis:'X'}),null);
});

import {incidentEndpointHit} from '../src/sketcher/viewport/endpointPick.js';
const hit=(id,distance,radius=50)=>({object:{userData:{sketchNodeIds:[id],sketchNodePickRadius:radius}},instanceId:0,distance});
test('near incident physical node triangle wins over a pipe cap, only when unambiguous',()=>{
 const p={endpoints:['A','B'],pipeDistance:1000,pipeRadius:40};
 assert.equal(incidentEndpointHit({...p,hits:[hit('B',1005)]}),'B');
 assert.equal(incidentEndpointHit({...p,hits:[hit('B',998),hit('B',1005)]}),'B');
 assert.equal(incidentEndpointHit({...p,hits:[hit('C',1001)]}),null);
 assert.equal(incidentEndpointHit({...p,hits:[hit('A',999),hit('B',1002)]}),null);
 assert.equal(incidentEndpointHit({...p,hits:[hit('B',1051)]}),null);
 assert.equal(incidentEndpointHit({...p,hits:[]}),null);
});

import * as THREE from 'three';
test('actual orthographic subpixel endpoint overlap returns near node without widening triangles',()=>{
 const material=new THREE.MeshBasicMaterial();
 const node=new THREE.InstancedMesh(new THREE.OctahedronGeometry(50,0),material,1);
 node.setMatrixAt(0,new THREE.Matrix4().makeTranslation(5000,0,0));node.userData={sketchNodeIds:['C'],sketchNodePickRadius:50};node.updateMatrixWorld(true);
 const pipe=new THREE.Mesh(new THREE.CylinderGeometry(40,40,5000,8),material);
 pipe.position.set(2500,0,0);pipe.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3(1,0,0));pipe.updateMatrixWorld(true);
 const ray=new THREE.Raycaster(new THREE.Vector3(4991.4,6.4,10000),new THREE.Vector3(0,0,-1));
 const ph=ray.intersectObject(pipe,false)[0],nh=ray.intersectObject(node,false)[0];
 assert.ok(ph&&nh);assert.ok(ph.distance<nh.distance);
 assert.equal(incidentEndpointHit({endpoints:['B','C'],pipeDistance:ph.distance,pipeRadius:40,hits:[ph,nh]}),'C');
 assert.equal(incidentEndpointHit({endpoints:['A','B'],pipeDistance:ph.distance,pipeRadius:40,hits:[ph,nh]}),null);
});

import {canvasSelectionFromHits} from '../src/sketcher/viewport/endpointPick.js';
test('drafting plane settles actual current physical ray and never an obsolete hovered node',()=>{
 const plane={geometry:{type:'PlaneGeometry'}},pipe={object:{userData:{sketchPipeEntries:[{id:'Q',startNode:'B',endNode:'C',radius:40}]}},instanceId:0,distance:1000,point:new THREE.Vector3(4991,6,40)};
 const planeHit={object:plane,distance:1040};
 assert.deepEqual(canvasSelectionFromHits([planeHit,pipe,hit('C',1005)],plane),{kind:'node',id:'C'});
 assert.deepEqual(canvasSelectionFromHits([planeHit,pipe],plane),{kind:'segment',id:'Q',point:[4991,6,40]});
 assert.equal(canvasSelectionFromHits([planeHit],plane),null);
 assert.equal(canvasSelectionFromHits([planeHit,pipe,{object:{userData:{}},distance:996}],plane),null);
});

import {createNodePressOwner} from '../src/sketcher/viewport/endpointPick.js';
test('same physical node press owns plane-only click; real blank press, drag and stale intent still cannot select',()=>{
 const s={...model(),selectedNodeId:'C',selectedSegmentId:null};
 const e=(over={})=>({nativeEvent:{button:0,pointerId:1,clientX:1047,clientY:514,timeStamp:100,...over}});
 const p=createNodePressOwner();
 p.begin(e(),s,'C');assert.equal(p.consume(e({timeStamp:105}),s),'C');assert.equal(p.consume(e({timeStamp:105}),s),null);
 p.begin(e(),s,'C');p.clear();assert.equal(p.consume(e({timeStamp:105}),s),null);
 for(const change of [{clientX:1050},{pointerId:2},{timeStamp:2201},{button:2}]){
  p.begin(e(),s,'C');assert.equal(p.consume(e(change),s),null);
 }
 for(const change of [{interactionEpoch:3},{selectedNodeId:'A'},{activeTool:'drawPipe'},{interactionMode:'view'},{nodes:{...s.nodes}},{segments:[...s.segments]}]){
  p.begin(e(),s,'C');assert.equal(p.consume(e({timeStamp:105}),{...s,...change}),null);
 }
});
