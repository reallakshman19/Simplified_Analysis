import test from 'node:test';
import assert from 'node:assert/strict';
import { loadBM01, compareBM01 } from '../src/benchmarking/samples/bm01.js';
import { canonicalGeometryToSketcher, sketcherToCanonicalGeometry } from '../src/core/geometry/adapters/sketcherToCanonicalGeometry.js';
import { circularSection, thermalProperties } from '../src/core/engineering-data/screeningProperties.js';
import { solveRackLoopOrder } from '../src/core/solvers/piperack/solveRackLoopOrder.js';
test('BM01 reference comparisons through real canonical Sketcher adapters',()=>{
 const {nodes,segments}=canonicalGeometryToSketcher(loadBM01());
 const result=compareBM01(sketcherToCanonicalGeometry(nodes,segments));
 assert.equal(result.passed,result.total,JSON.stringify(result.rows.filter(r=>!r.passed)));
 nodes['220'].pos[0]+=100;
 assert.ok(compareBM01(sketcherToCanonicalGeometry(nodes,segments)).passed<result.total);
});
test('shared differential properties, section and actual cold rack solver',()=>{
 const t=thermalProperties({material:'Carbon Steel',tInstall:100,tOperate:300});
 assert.ok(Math.abs(t.strain-0.001325)<1e-12);
 assert.ok(Math.abs(circularSection({od:16,wall:0.5}).inertia-731.942)<0.01);
 const result=solveRackLoopOrder([{id:'L1',sizeNps:8,schedule:'40',material:'Carbon Steel',tInstall:70,tOperate:-100}],{anchorDistanceFt:200,allowableStressPsi:20000});
 assert.ok(Math.abs(result.lines[0].deltaIn+1.15)<1e-9);
 assert.ok(result.lines[0].L_req_ft>0);
 assert.ok(result.lines[0].loopOrder>0);
});
