import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';import {previewUxmlPhysicalProjection} from '../src/sketcher/adapters/reviewUxmlPhysicalProjection.js';import {createVectorModelSvg} from '../src/sketcher/svg/vectorModel.js';
test('ISO02B actual same-source reviewed WT01 vector export 39 members, 4 curves, 11 support markers and phase bound',()=>{
 const s=prepareSourceImport('uxml',fs.readFileSync('tests/fixtures/uxml/editor-wt01-c2.uxml','utf8')),p=previewUxmlPhysicalProjection({...s,interactionMode:'edit'}),before=JSON.stringify(p.nodes),r=createVectorModelSvg(p);
 assert.equal(r.summary.members,39);assert.equal(r.summary.nodes,40);assert.equal(r.summary.issues.length,0);assert.equal((r.svg.match(/data-member-id=/g)??[]).length,39);assert.equal((r.svg.match(/data-type="ELBOW"/g)??[]).length,4);assert.equal((r.svg.match(/data-support-node=/g)??[]).length,11);assert.ok(!r.svg.includes('<image'));assert.equal(JSON.stringify(p.nodes),before);assert.notEqual(r.svg,createVectorModelSvg(p,{quadrant:'SW',labels:false}).svg);
});
test('ISO02B invalid source arc visibly dashed; XML labels escaped, illegal ports refuse',()=>{
 const m={nodes:{A:{pos:[0,0,0]},B:{pos:[1000,0,0],label:'<script>'}},segments:[{id:'X"bad',startNode:'A',endNode:'B',properties:{type:'ELBOW'}}]};const r=createVectorModelSvg(m);assert.equal(r.summary.issues.length,1);assert.match(r.svg,/stroke-dasharray/);assert.match(r.svg,/&lt;script&gt;/);assert.ok(!r.svg.includes('<script>'));assert.throws(()=>createVectorModelSvg({...m,nodes:{A:m.nodes.A}}),/missing port/);
});
import * as THREE from 'three';
import {viewportProjection,createCurrentViewSvg,resultVectorLines} from '../src/sketcher/svg/currentViewVector.js';
test('orthographic and perspective live matrix matches independent THREE project; clips crossing near and lateral planes',()=>{
 for(const camera of [new THREE.OrthographicCamera(-4,4,3,-3,.1,100),new THREE.PerspectiveCamera(60,4/3,.1,100)]){
  camera.position.set(4,-5,8);camera.lookAt(0,0,0);camera.updateMatrixWorld();const width=800,height=600,matrix=new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).toArray(),p=[1,0,0];
  const {point,line}=viewportProjection({matrix,width,height}),expected=new THREE.Vector3(...p).project(camera);
  assert.ok(Math.abs(point(p)[0]-(expected.x+1)*400)<1e-9);assert.ok(Math.abs(point(p)[1]-(1-expected.y)*300)<1e-9);
  assert.equal(point(camera.position.clone().multiplyScalar(2).toArray()),null);
  const crossing=line(p,camera.position.clone().multiplyScalar(2).toArray());assert.ok(crossing&&crossing.flat().every(Number.isFinite));
 }
});
test('current camera output uses exact scope and reports clipping; stale overlay cannot publish',()=>{
 const m={nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[1,0,0],type:'free'},C:{pos:[50,50,0],type:'free'},D:{pos:[51,50,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE'}},{id:'Q',startNode:'C',endNode:'D',properties:{type:'PIPE'}}]};
 const c=new THREE.OrthographicCamera(-2,2,2,-2,.1,100);c.position.set(0,0,10);c.lookAt(0,0,0);c.updateMatrixWorld();const camera={matrix:new THREE.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse).toArray(),width:400,height:400,view:'XY'};
 const r=createCurrentViewSvg(m,m,camera,{resultView:{mode:'support',caseId:'SUS'},calc:{}});assert.equal(r.summary.clipped,1);assert.equal(r.summary.overlay.lines,0);assert.match(r.svg,/data-member-id="P"/);assert.doesNotMatch(r.svg,/data-member-id="Q"|data-result-id/);assert.equal(r.summary.overlay.status,'NO_HANDOFF');
 const rows=[{id:'A',anchor:[0,0,0],force:[3,4,0]}],a=resultVectorLines(m,rows,{mode:'support'}),b=resultVectorLines(m,[{...rows[0],force:[-3,-4,0]}],{mode:'support'});
 assert.equal(a.length,3);assert.deepEqual(a[0].b,b[0].b.map(v=>-v||0));
});
