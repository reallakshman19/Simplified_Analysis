import test from 'node:test';import assert from 'node:assert/strict';import {measure} from '../src/3d-analysis/advanced/measurement.js';
test('3-4-12 distance',()=>assert.equal(measure([0,0,0],[3,4,12],'Z').distance,13));
test('signed coordinate deltas',()=>assert.deepEqual(measure([10,20,30],[1,2,3],'Z').delta,[-9,-18,-27]));
test('all vertical axes select true elevation',()=>['X','Y','Z'].forEach((axis,i)=>assert.equal(measure([1,2,3],[4,6,8],axis).elevationChange,[3,4,5][i])));
test('inch conversion exact for 25.4mm',()=>assert.equal(measure([0,0,0],[25.4,0,0],'X','in').distance,1));
test('survey origin is not silently substituted',()=>assert.equal(measure([-3,20,50],[-2,21,60],'Z').elevationA,50));
test('coincident nodes legitimately zero',()=>assert.equal(measure([1,2,3],[1,2,3],'Z').distance,0));
test('missing invalid axis or unsupported units not calculated',()=>{for(const x of [measure(null,[1,2,3],'Z'),measure([0,0,0],[1,2,NaN],'Z'),measure([0,0,0],[1,2,3],'Q'),measure([0,0,0],[1,2,3],'Z','ft')])assert.equal(x,null);});
