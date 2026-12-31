import test from 'node:test';
import assert from 'node:assert/strict';
import { loadBM03 } from '../src/benchmarking/samples/bm03.js';
import { solveRackProject } from '../src/core/solvers/piperack/solveRackProject.js';
import {captureCalculation,attachCalculationResult} from '../src/core/solvers/calculationRevision.js';
import {createRackIsoHandoff} from '../src/iso-migration/rackHandoff.js';

const fixture=()=>{
  const c=captureCalculation(loadBM03(),1);
  return attachCalculationResult(c,solveRackProject(c.input));
};
test('BM03 current rack transfers original coordinates, OD/wall, IDs, and bilateral restraint masks',()=>{
  const r=fixture(),before=structuredClone(r);
  const {doc}=createRackIsoHandoff(r,r.key);
  assert.equal(doc.nodes.length,90);assert.equal(doc.segments.length,84);
  assert.equal(doc.rackHandoff.sourceRevision,r.revision);
  assert.equal(doc.rackHandoff.qualification,'NOT_ASSESSED');
  assert.deepEqual(doc.rackHandoff.sourceLineIds,r.input.lines.map(l=>l.id));
  const sourceNodes=Object.values(r.result.geometries).flatMap(m=>m.nodes);
  const sourceSegments=Object.values(r.result.geometries).flatMap(m=>m.segments);
  for(const n of doc.nodes){
    const source=sourceNodes.find(s=>s.id===n.id);
    assert.deepEqual([n.x,n.y,n.z],[source.x,source.y,source.z]);
    assert.deepEqual(n.meta.sketcherSupport?.restraint,source.meta.sketcherSupport?.restraint);
    if(source.restraint==='SUPPORT'){assert.equal(n.restraint,'VERTICAL');assert.equal(n.meta.contacts,undefined);}
  }
  for(const s of doc.segments){
    const source=sourceSegments.find(t=>t.id===s.id);
    assert.deepEqual([s.startNodeId,s.endNodeId],[source.startNodeId,source.endNodeId]);
    assert.equal(s.diameter,source.meta.od_mm);assert.equal(s.thickness,source.meta.wall_mm);
    assert.equal(s.meta.sourceRackGeometryOnly,true);
  }
  // 8-inch nominal bore is NOT the actual OD.
  const eight=doc.segments.find(s=>s.meta.sourceRackLineId==='L8');
  assert.equal(eight.diameter,219.075);
  assert.notEqual(eight.diameter,eight.meta.sourceNominalDiameterMm);
  assert.equal(doc.results,undefined);assert.equal(doc.frameResults,undefined);
  assert.deepEqual(r,before);
});
test('stale, incomplete, disconnected, duplicate, or altered restraint data cannot hand off',()=>{
  const r=fixture();
  assert.throws(()=>createRackIsoHandoff(r,'different'),/current rack/);
  for(const change of [
    x=>delete x.result.geometries.L2,
    x=>x.result.geometries.L16.nodes.pop(),
    x=>x.result.geometries.L16.segments[0].endNodeId='missing',
    x=>x.result.geometries.L16.nodes[1].meta.sketcherSupport.restraint.z=false,
    x=>x.result.geometries.L16.segments[0].meta.od_mm=0,
    x=>x.result.geometries.L16.segments[0].meta.thermalStrain=NaN,
  ]){const adverse=structuredClone(r);change(adverse);assert.throws(()=>createRackIsoHandoff(adverse,adverse.key));}
});
