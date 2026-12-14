import assert from 'node:assert/strict';
import test from 'node:test';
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
