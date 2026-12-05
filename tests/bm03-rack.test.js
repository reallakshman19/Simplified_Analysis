import test from 'node:test';
import assert from 'node:assert/strict';
import {loadBM03,compareBM03} from '../src/benchmarking/samples/bm03.js';
import {referenceBM03} from '../benchmarks/samples/BM-03/reference.mjs';
test('six-line two-bay rack reference',()=>{
 const p=loadBM03(),r=compareBM03(p);assert.equal(r.total,587);assert.equal(r.passed,r.total,JSON.stringify(r.rows.filter(x=>!x.passed)));const o=referenceBM03();
 for(const row of r.rows)assert.ok(Math.abs(o[row.key]-row.expected)<=row.tolerance,row.key);
 assert.equal(Object.keys(r.result.frameResults).length,6);assert.ok(r.result.clearancePairs.every(x=>x.minimumClearanceMm>=100));
 assert.ok(Math.abs(r.result.totalSupportForceN[2]-9.80665*r.result.totalMassKg)<.001);
 p.lines[0].tOperate=300;const n=compareBM03(p);assert.ok(n.passed<r.passed);
});

test('unknown section leaves other rack lines calculable without substituting unrelated diameter',()=>{
 const p=loadBM03();p.lines[0].sizeNps=99;const r=compareBM03(p);assert.equal(r.result.status,'PARTIAL');assert.equal(Object.keys(r.result.frameResults).length,5);assert.ok(!r.result.layout.layout.some(x=>x.id==='L16'));assert.equal(p.lines.length,6);
});
