import assert from 'node:assert/strict';
import test from 'node:test';
import {weldoletFlexibility,weldoletBranchSpringRates} from '../scripts/bm3-weldolet-flexibility.mjs';
import {branchEndGeometry} from '../src/vendors/pcd/src/engine/frame/branchEndCondition.js';
import {axesTransform3d} from '../src/vendors/pcd/src/engine/frame/stiffness3d.js';
import {bm3WeldoletGeometry} from '../scripts/bm3-weldolet-geometry.mjs';

const source=(reversed=false)=>{
 const segments=['r1','r2','b1'].map((id,i)=>({id:'ACCDB.'+id, type:'PIPE', diameter:i===2?.0267:.1143, thickness:i===2?.0039:.006}));
 const member=(id,key,end,reverse=false)=>({id,from:reverse?'N:'+key:'N:2',to:reverse?'N:2':'N:'+key,
  startMm:reverse?end:[0,0,0],endMm:reverse?[0,0,0]:end});
 return {edition:'B31_3_2022_B31J_2017',declarations:[{TYPE:5,NODE:2,SIF_PTR:4}],
  segments,members:[member('r1',1,[-400,0,0]),member('r2',3,[400,0,0]),member('b1',4,[0,80,0],reversed)]};
};
test('A declared weldolet uses header OD for its surface, independent of flex and element order',()=>{
 for(const reversed of [false,true]){
  const input=source(reversed);
  input.members.reverse();
  const {tees,unmodeled}=bm3WeldoletGeometry(input);
  assert.deepEqual(unmodeled,[]); assert.equal(tees.length,1);
  const t=tees[0];
  assert.equal(t.branchId,'b1'); assert.equal(t.end,reversed?'END':'START'); assert.equal(t.sourcePointer,4);
  assert.ok(Math.abs(t.offsetMm[1]-57.15)<1e-10);
  assert.deepEqual(t.rotationalSprings_NmmPerRad,{});
 }
});
test('Ambiguous, unsupported or explicitly offset branches are not fabricated',()=>{
 for(const corrupt of [
  s=>s.declarations.push({TYPE:3,NODE:2,SIF_PTR:7}),
  s=>{s.edition='B31_3_2018_APPENDIX_D';},
  s=>{s.members[2].endMm=[10,80,0];},
  s=>{s.members[2].endMm=[0,40,0];},
  s=>{s.segments[1].diameter=.17;},
  s=>{s.segments[2].meta={analysis:{offset:{}}};},
  s=>{s.existingTees=[{branchId:'b1'}];},
 ]){
  const s=source();corrupt(s);
  const r=bm3WeldoletGeometry(s);assert.equal(r.tees.length,0);assert.equal(r.unmodeled.length,1);
 }
 const s=source();s.declarations[0].TYPE=3;
 assert.deepEqual(bm3WeldoletGeometry(s),{tees:[],unmodeled:[]});
});

const ones={inPlane:1,outOfPlane:1,torsional:1};
const welding=()=>({flexibility:{run:ones,branch:ones}});
test('Sketch 2.6 uses mean diameters and keeps unity free of an artificial finite spring',()=>{
 const dims={runOuterDiameter:114.3,runWallThickness:6,branchOuterDiameter:26.7,branchWallThickness:3.9};
 const flex=weldoletFlexibility(dims,welding);
 assert.equal(flex.branch.outOfPlane.toFixed(6),'1.299454');
 assert.deepEqual(flex.run,ones);
 const small=weldoletFlexibility({...dims,branchOuterDiameter:21.3,branchWallThickness:3.7},welding);
 assert.deepEqual(small.branch,ones);
 assert.deepEqual(weldoletBranchSpringRates(small.branch,203390.703125,78711,21.3,3.7),{});
 const big=weldoletBranchSpringRates(flex.branch,203390.703125,78711,26.7,3.9);
 assert.deepEqual(Object.keys(big),['RY']);
 assert.equal((big.RY*Math.PI/180000).toFixed(2),'2238.55');
 assert.equal(weldoletFlexibility({...dims,runWallThickness:.5},welding),null);
});
test('Out-of-plane compliance rotates about the in-plane axis, at either element end',()=>{
 for(const reversed of [false,true]){
  const s=source(reversed); s.weldingFactors=welding;
  const m=s.members[2];Object.assign(m,{E_MPa:203390.703125,G_MPa:78711});
  const t=bm3WeldoletGeometry(s).tees[0];
  assert.equal(t.kind,'WELDOLET_DIRECTIONAL');
  assert.deepEqual(Object.keys(t.rotationalSprings_NmmPerRad),['RY']);
  const dx=[0,reversed?-80:80,0], branch=branchEndGeometry({id:'b1',type:'PIPE',meta:{sourceTeeEnd:t}},dx);
  const {R}=axesTransform3d(dx,branch.planeNormal);
  assert.equal(Math.abs(R[1][0]),1); // local Y lies along the header within the tee plane
  assert.equal(Math.abs(R[2][2]),1); // local Z is normal to the tee plane
  assert.equal(branch.base,reversed?6:0);
  s.members[0].endMm=[-50,0,0];
  const short=bm3WeldoletGeometry(s).tees[0];
  assert.equal(short.kind,'WELDOLET_SURFACE_ONLY');
 }
});

test('Nominal rigid continuity is explicit and cannot bypass the near-rigid adjacency threshold',()=>{
 const s=source();s.weldingFactors=welding;s.members[0].endMm=[-127,0,0];
 Object.assign(s.members[2],{E_MPa:203390.703125,G_MPa:78711});
 s.members.push({id:'rig',from:'N:1',to:'N:5',startMm:[-127,0,0],endMm:[-600,0,0]});
 s.segments.push({id:'ACCDB.rig',type:'RIGID',diameter:.1143,thickness:.006,meta:{analysis:{rigid:{}}}});
 assert.equal(bm3WeldoletGeometry(s).tees[0].flexibility,null);
 s.allowNonAdjacentNominalRigid=true;
 assert.match(bm3WeldoletGeometry(s).tees[0].flexibility.headerBasis,/CAESAR comparison/);
 s.members[0].endMm=[-20,0,0];s.members.at(-1).startMm=[-20,0,0];
 assert.equal(bm3WeldoletGeometry(s).tees[0].flexibility,null);
});
