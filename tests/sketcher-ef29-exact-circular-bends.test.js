import test from 'node:test';import assert from 'node:assert/strict';import {exactCiiCircularTangent} from '../src/sketcher/adapters/cii14ExactCircularTangent.js';
test('EF29 exact nonorthogonal native radius and source angle are retained; no silent radius shrink',()=>{
 const R=381,t=R*Math.tan(Math.PI/8),corner=[0,0,0],a=[-t,0,0],b=[t/Math.SQRT2,t/Math.SQRT2,0],r=exactCiiCircularTangent(a,b,corner,45,R,114.3);assert.ok(r);assert.equal(r.radius,R);assert.ok(Math.abs(r.sweep-Math.PI/4)<1e-12);assert.ok(Math.abs(Math.hypot(...r.arrival.map((v,i)=>v-r.center[i]))-R)<1e-10);assert.ok(Math.abs(Math.hypot(...r.departure.map((v,i)=>v-r.center[i]))-R)<1e-10);
 assert.equal(exactCiiCircularTangent(a,b,corner,45,R-1,114.3),null);assert.equal(exactCiiCircularTangent(a,b,corner,90,R,114.3),null);assert.equal(exactCiiCircularTangent(a,b,corner,45,30,114.3),null);
 const shifted=[a[0]+.0005,0,0],p=exactCiiCircularTangent(shifted,b,corner,45,R,114.3);assert.ok(p);assert.equal(p.radius,R);assert.ok(p.portCorrectionMm[0]<.002);
});
