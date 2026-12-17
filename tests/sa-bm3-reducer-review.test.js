import assert from 'node:assert/strict';
import test from 'node:test';
import {applyBm3ReducerOverrides,normalizeReducerOverrides} from '../src/3d-analysis/model/bm3ReducerReview.js';
import {bm3WhatIf,normalizeBm3ReviewProfile} from '../src/3d-analysis/model/bm3ReviewSettings.js';

const digest='a'.repeat(64), profileDigest='b'.repeat(64);
const recorded={inletOdMm:200,inletWallMm:10,outletOdMm:150,outletWallMm:8};
const source={id:'E1',from:'N:10',to:'N:20',recorded};
const reducer={id:'E1',type:'REDUCER',startNodeId:'N:10',endNodeId:'N:20',diameter:200,thickness:10,
 meta:{pipe:{od_mm:200,wall_mm:10},outletOdMm:150,outletWallMm:8,sourceCorrosionMm:2}};
const pipe={id:'E2',type:'PIPE',meta:{}}, geometry={segments:[reducer,pipe]};
const edit={id:'E1',from:'N:10',to:'N:20',digest,profileDigest,values:{outletWallMm:9},reason:'Reviewed sample'};
const run=(rows,overrides=[],g=geometry)=>applyBm3ReducerOverrides(g,rows,normalizeReducerOverrides(overrides),digest,profileDigest);
test('Reducer uses recorded, explicitly edited and restored values without source mutation',()=>{
 const before=run([source]); assert.equal(before.geometry,geometry);
 assert.deepEqual(before.applied[0],{id:'E1',status:'RECORDED',values:recorded});
 const x=run([source],[edit]);
 assert.equal(x.geometry.segments[0].meta.outletWallMm,9);
 assert.equal(reducer.meta.outletWallMm,8); assert.equal(x.geometry.segments[1],pipe);
 assert.equal(x.applied[0].status,'OVERRIDE');
 assert.deepEqual(run([source]).applied,before.applied);
 const restore=normalizeBm3ReviewProfile(JSON.parse(JSON.stringify({digest,mechanics:{reducerOverrides:[edit]}})));
 assert.deepEqual(restore.mechanics.reducerOverrides,[edit]);
 assert.equal(bm3WhatIf(null,restore.mechanics,4),true);
 assert.equal(bm3WhatIf(null,{},4),false);
});
test('Rejects invalid sections, reversed ports, stale job profiles and unsupported spans',()=>{
 for(const patch of [{profileDigest:'c'.repeat(64)},{digest:'c'.repeat(64)},{from:'N:20',to:'N:10'},{values:{outletWallMm:77}},{values:{outletWallMm:0}},{values:{inletWallMm:1}},{reason:''}])
  assert.throws(()=>run([source],[{...edit,...patch}]));
 assert.throws(()=>run([],[edit]));
 assert.throws(()=>run([source],[edit,edit]));
 const straight={...reducer,type:'PIPE'};
 const unr=run([source],[],{segments:[straight]});
 assert.deepEqual(unr.applied,[{id:'E1',status:'UNRESOLVED',values:null}]);
 assert.throws(()=>run([source],[edit],{segments:[straight]}));
});
