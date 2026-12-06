import test from 'node:test';
import assert from 'node:assert/strict';
import {sampleIds,loadSample,compareSample} from '../src/benchmarking/samples/sampleRegistry.js';
import {solveSpatialFrame} from '../src/core/solvers/frame/solveSpatialFrame.js';
import {specialistReference} from '../benchmarks/samples/specialistReference.mjs';
import unit from '../benchmarks/samples/BM-06/model.json' with {type:'json'};
import unitSettings from '../benchmarks/samples/BM-02/settings.json' with {type:'json'};
test('all fifteen registered samples calculate against fixed references',()=>{
 assert.equal(sampleIds.length,16);
 for(const id of sampleIds){const x=loadSample(id),r=compareSample(id,x.geometry,id==='BM-03'?x.rack:x.settings);assert.ok(r.total>0,id);assert.equal(r.passed,r.total,id+' '+JSON.stringify(r.rows.filter(x=>!x.passed).slice(0,3)));if(id==='BM-01'){const f=compareSample(id,x.geometry,x.settings,true);assert.equal(f.passed,f.total);}}
});
test('specialist independent reference and sparse large network',()=>{
 for(const id of ['BM-04','BM-07','BM-08','BM-09','BM-10','BM-12']){const x=loadSample(id),r=compareSample(id,x.geometry,x.settings),expected=specialistReference(id,x.geometry,x.settings,unit,unitSettings);for(const row of r.rows)assert.ok(Math.abs(row.expected-expected[row.key])<=row.tolerance,row.key);}
 const x=loadSample('BM-12'),r=solveSpatialFrame(x.geometry,x.settings);assert.equal(r.totalDof,1518);assert.ok(r.solverStatistics.assembledNonzeros<r.solverStatistics.denseEquivalentEntries/100);assert.ok(r.freeForceResidualN<.001);
 const small=loadSample('BM-02'),dense=compareSample('BM-02',small.geometry,{...small.settings,linearSolver:'dense'}),sparse=compareSample('BM-02',small.geometry,{...small.settings,linearSolver:'sparse'});assert.equal(dense.passed,dense.total);assert.equal(sparse.passed,sparse.total);
 const free=structuredClone(small.geometry);free.nodes.forEach(n=>{n.restraint='FREE';n.meta.sketcherSupport={restraint:{}};});assert.equal(solveSpatialFrame(free,{...small.settings,nodeOverrides:{},linearSolver:'sparse'}).status,'UNDEFINED');
});

import {resolveFrameSettings} from '../src/core/settings/resolveFrameSettings.js';
import {runEngineeringAsync} from '../src/core/solvers/runEngineeringAsync.js';
test('frame settings inheritance and async nonbrowser fallback',async()=>{const r=resolveFrameSettings({defaultOperateTemp_F:300,defaultInstallTemp_F:70,corrosionAllowance_in:.1},{tOperate:0},{tInstall:100});assert.equal(r.values.tOperate,0);assert.equal(r.values.tInstall,100);assert.equal(r.origins.tInstall,'load-case');assert.equal(r.values.corrosionMm,2.54);const x=loadSample('BM-07'),result=await runEngineeringAsync({geometry:x.geometry,frameSettings:x.settings});assert.equal(result.status,'CALCULATED');const c=new AbortController();c.abort();await assert.rejects(runEngineeringAsync({}, {signal:c.signal}),/cancelled/);});
