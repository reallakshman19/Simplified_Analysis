import test from 'node:test';import assert from 'node:assert/strict';
import {toUxmlXml} from '../src/core/pcd/pcdApi.js';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {exportEditedUxml} from '../src/sketcher/adapters/exportEditedUxml.js';
import {CII14_REVIEW_HOLD} from '../src/core/geometry/adapters/cii14GeometryReview.js';
// Entirely synthetic converter-shaped input; no private source payload.
import {graph} from './fixtures/uxml/cii14-geometry-review-control.mjs';
test('CII14 review uses exact declared stations and source physical segments, never fuses short or coincident unrelated endpoints',()=>{
 const raw=toUxmlXml(graph()),s=prepareSourceImport('uxml',raw);assert.equal(s.segments.length,4);assert.equal(Object.keys(s.nodes).length,6);
 const p1=s.segments.find(x=>x.id==='P1:SEG'),r=s.segments.find(x=>x.id==='R1:SEG'),p2=s.segments.find(x=>x.id==='P2:SEG'),ind=s.segments.find(x=>x.id==='Independent:SEG');
 assert.equal(p1.endNode,r.startNode);assert.equal(r.endNode,p2.startNode);assert.notEqual(r.endNode,ind.startNode);assert.equal(r.properties.type,'RIGID');assert.notEqual(r.properties.calc3dRigid,true);assert.equal(r.properties.od_mm,114.3);assert.equal(r.properties.wall_mm,6.02);
 assert.equal(s.sourceModel.rawText,raw);assert.equal(s.sourceModel.cii14GeometryReview.analysisRelease,'BLOCKED');assert.equal(s.sourceModel.records.find(r=>r.id==='SUP').restraintEvidence.nodeId,p2.startNode);assert.equal(s.nodes[p2.startNode].type,'free');assert.equal(s.nodes[p2.startNode].meta.uxmlSupportRecords.length,1);assert.ok(s.diagnostics.some(d=>d.code==='SYNTHETIC_SOURCE_HOLD'));
 assert.ok(buildSketchAnalysisInput(s).settings.sourceCriticalHolds.includes(CII14_REVIEW_HOLD));const altered=structuredClone(s);delete altered.sourceModel.cii14GeometryReview;for(const s of altered.segments)delete s.properties.componentMechanicsReview;assert.ok(buildSketchAnalysisInput(altered).settings.sourceCriticalHolds.includes(CII14_REVIEW_HOLD));assert.throws(()=>exportEditedUxml(s),/native Save/);
});
test('CII14 review refuses unowned or missing stations instead of inventing topology',()=>{
 for(const change of [g=>delete g.anchors[0].meta.ciiStationId,g=>g.segments[0].endAnchorId=g.anchors[2].id,g=>g.segments[0].type='SOME_UNSUPPORTED_AXIS',g=>g.anchors[1].point.x=0,g=>g.anchors[1].meta.ciiStationId='10']){
  const g=graph();change(g);if(g.anchors[1].meta.ciiStationId==='10')g.anchors[1].point.x=0;
  assert.throws(()=>prepareSourceImport('uxml',toUxmlXml(g)),/CII14 geometry review/);
 }
});
