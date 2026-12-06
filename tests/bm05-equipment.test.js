import test from 'node:test';
import assert from 'node:assert/strict';
import {loadBM05,compareBM05} from '../src/benchmarking/samples/bm05.js';
import {referenceBM05} from '../benchmarks/samples/BM-05/reference.mjs';
import {translateWrench,toNozzleLoads,vendorInteraction,flangeScreen} from '../src/core/solvers/equipment/equipmentLoads.js';
import {canonicalGeometryToSketcher,sketcherToCanonicalGeometry} from '../src/core/geometry/adapters/sketcherToCanonicalGeometry.js';
test('BM05 independent equipment calculations through canonical graph',()=>{
 const {geometry,project}=loadBM05(),g=canonicalGeometryToSketcher(geometry);
 const r=compareBM05(sketcherToCanonicalGeometry(g.nodes,g.segments),project);
 assert.equal(r.total,396);assert.equal(r.passed,r.total,JSON.stringify(r.rows.filter(x=>!x.passed)));
 const oracle=referenceBM05(geometry,project);
 for(const row of r.rows)assert.ok(Math.abs(oracle[row.key]-row.expected)<=row.tolerance,row.key);
 project.connections[1].pointMm[2]+=250;assert.ok(compareBM05(geometry,project).passed<r.passed);
});
test('wrench translation and signed directional allowables',()=>{
 const w={forceN:[100,0,0],momentNmm:[0,0,0],pointMm:[0,10,0]};
 assert.equal(translateWrench(w,[0,0,0]).momentNmm[2],-1000);
 const l=toNozzleLoads(w,[0,0,0],{radial:[0,1,0],longitudinal:[0,0,1]});
 assert.equal(l.F_c,100);assert.equal(l.M_l,-1000);
 assert.equal(vendorInteraction({F_r:-100},{F_r:{positive:200,negative:50}}).ratio,2);
 assert.equal(vendorInteraction({F_r:100},{F_r:200}).status,'PARTIAL');
 assert.equal(flangeScreen({F_r:0,M_l:0,M_c:0,G:8,P_R:100,P_D:120}).legacyStatus,'EXCEEDS');
});
