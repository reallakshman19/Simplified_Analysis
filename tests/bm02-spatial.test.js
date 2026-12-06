import test from 'node:test';
import assert from 'node:assert/strict';
import {loadBM02,bm02Settings,compareBM02} from '../src/benchmarking/samples/bm02.js';
import {loadBM01} from '../src/benchmarking/samples/bm01.js';
import {compareBM01Frame} from '../src/benchmarking/samples/bm01Frame.js';
import {canonicalGeometryToSketcher,sketcherToCanonicalGeometry} from '../src/core/geometry/adapters/sketcherToCanonicalGeometry.js';
import {solveSpatialFrame} from '../src/core/solvers/frame/solveSpatialFrame.js';
import {independentSpatial} from '../benchmarks/samples/BM-02/reference.mjs';
const roundtrip=m=>{const g=canonicalGeometryToSketcher(m);return sketcherToCanonicalGeometry(g.nodes,g.segments);};
test('BM02 3D production result matches fixed independent references and equilibrium',()=>{
 const r=compareBM02(roundtrip(loadBM02()));
 assert.equal(r.total,781);assert.equal(r.passed,r.total,JSON.stringify(r.rows.filter(v=>!v.passed)));
 assert.ok(r.result.globalEquilibrium.slice(0,3).every(v=>Math.abs(v)<.001));
 assert.ok(r.result.globalEquilibrium.slice(3).every(v=>Math.abs(v)<.01));
 assert.ok(r.result.freeForceResidualN<.001);assert.ok(r.result.freeMomentResidualNmm<.01);
 const empty=compareBM02(roundtrip(loadBM02()),{fluidDensityKgM3:0});
 assert.ok(empty.passed<r.passed);assert.ok(empty.result.totalMassKg<r.result.totalMassKg);
 const oracle=independentSpatial(loadBM02(),bm02Settings());
 for(const row of r.rows)assert.ok(Math.abs(oracle[row.key]-row.expected)<=row.tolerance,row.key);
});
test('shared frame refactor retains BM01 planar reference',()=>{const r=compareBM01Frame(roundtrip(loadBM01()));assert.equal(r.passed,r.total);});
test('3D cantilever analytical reference, y and z flexure, torsion and thermal expansion',()=>{
 const od=100,wall=5,L=2000,E=200000,G=E/2.6,A=Math.PI/4*(od**2-(od-2*wall)**2),I=Math.PI/64*(od**4-(od-2*wall)**4);
 const m={unit:'mm',nodes:[{id:'A',x:0,y:0,z:0,restraint:'ANCHOR'},{id:'B',x:L,y:0,z:0,meta:{loads:{x:1000,y:200,z:-300,rx:40000}}}],segments:[{id:'P',startNodeId:'A',endNodeId:'B',type:'PIPE',material:'Carbon Steel',meta:{od_mm:od,wall_mm:wall}}]};
 const r=solveSpatialFrame(m,{modulusMPa:E,shearModulusMPa:G,thermalStrain:.001,tInstall:70,tOperate:70,accelerationMmS2:[0,0,0]});
 assert.equal(r.status,'CALCULATED');const u=r.nodeResults.B.displacement;
 const expected=[L*.001+1000*L/(E*A),200*L**3/(3*E*I),-300*L**3/(3*E*I),40000*L/(2*G*I),300*L**2/(2*E*I),200*L**2/(2*E*I)];
 expected.forEach((v,i)=>assert.ok(Math.abs(v-u[i])<1e-8,'DOF '+i));
});
