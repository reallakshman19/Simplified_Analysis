import test from 'node:test';
import assert from 'node:assert/strict';
import {captureCalculation,inputKey,resultFreshness,attachCalculationResult,calculationProvenance} from '../src/core/solvers/calculationRevision.js';
test('engineering input revision detects actual changes rather than identity, retains immutable input basis',()=>{
 const input={geometry:{nodes:[{id:'A',x:0}],segments:[{meta:{massKg:0}}]},frameSettings:{nodeOverrides:{A:{loads:{mz:0}}}},rack:{lines:[{sizeNps:8}]},equipment:{connections:[]},methodology:'GUIDED_CANTILEVER'};
 const cap=captureCalculation(input,2),r=attachCalculationResult(cap,{status:'PARTIAL'});
 assert.equal(resultFreshness(r,inputKey(structuredClone(input),2)),'CURRENT');
 assert.equal(inputKey({b:2,a:1}),inputKey({a:1,b:2}));
 for(const edit of [x=>x.geometry.nodes[0].x=1,x=>x.geometry.segments[0].meta.massKg=1,x=>x.frameSettings.nodeOverrides.A.loads.mz=1,x=>x.rack.lines[0].sizeNps=10,x=>x.equipment.connections.push({id:'E'}),x=>x.methodology='2D_BUNDLE']){
  const changed=structuredClone(input);edit(changed);assert.equal(resultFreshness(r,inputKey(changed,2)),'HISTORICAL');
 }
 input.geometry.nodes[0].x=10;assert.equal(r.input.geometry.nodes[0].x,0);
 assert.equal(resultFreshness(r,inputKey(r.input,3)),'HISTORICAL');
 assert.equal(calculationProvenance(r,null).freshness,'HISTORICAL');
 assert.notEqual(inputKey({a:0}),inputKey({a:null}));assert.notEqual(inputKey({a:NaN}),inputKey({a:null}));
});
