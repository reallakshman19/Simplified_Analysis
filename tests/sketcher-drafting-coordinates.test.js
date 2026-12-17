import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveDraftingTarget as resolve,parseTypedXYZ } from '../src/sketcher/commands/draftingCoordinates.js';
const start=[120,230,340],point=[185,290,400];
for(const [plane,normal,axis] of [['XY',2,1],['XZ',1,2],['YZ',0,2]]){
  test(plane+' free point respects elevation',()=>{const p=resolve({point,plane,elevation:500}).pos;assert.equal(p[normal],500);});
  test(plane+' Alt retains both in-plane coordinates',()=>{const p=resolve({point,plane,elevation:500,start,alt:true}).pos;assert.equal(p[normal],start[normal]+point[axis]-start[axis]);for(let i=0;i<3;i++)if(i!==normal)assert.equal(p[i],start[i]);});
  test(plane+' Shift locks one in-plane axis',()=>{const p=resolve({point,plane,elevation:500,start,shift:true}).pos;assert.equal(p[normal],start[normal]);assert.equal(p.filter((v,i)=>v!==start[i]).length,1);});
}
test('node snap preserves exact off-plane coordinate',()=>assert.deepEqual(resolve({point,plane:'XY',elevation:0,snapNode:{id:'n',pos:start}}),{pos:start,targetId:'n'}));
test('grid snap does not change locked axes',()=>assert.deepEqual(resolve({point,plane:'XY',elevation:500,start,alt:true,snap:v=>Math.round(v/100)*100}).pos,[120,230,400]));
test('invalid point is not admitted as geometry',()=>assert.equal(resolve({point:[NaN,0,0],plane:'XY',elevation:0}),null));
test('typed XYZ parsing preserves signs and zeros',()=>assert.deepEqual(parseTypedXYZ('12.5, -20, 0'),[12.5,-20,0]));
test('malformed typed coordinate rejected',()=>assert.equal(parseTypedXYZ('1,2'),null));
