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
test('same-station distinct coordinates remain separate, discoverable issues and source bytes unchanged',async()=>{
 const g=graph();g.anchors.find(a=>a.id==='R1:EP1').point.x=100.01;
 const raw=toUxmlXml(g),s=prepareSourceImport('uxml',raw);
 const a=s.segments.find(x=>x.id==='P1:SEG'),b=s.segments.find(x=>x.id==='R1:SEG');
 assert.notEqual(a.endNode,b.startNode);assert.equal(s.nodes[a.endNode].pos[0],100);assert.equal(s.nodes[b.startNode].pos[0],100.01);
 assert.equal(s.sourceModel.rawText,raw);assert.equal(s.sourceModel.cii14GeometryReview.coordinateDisagreements.length,1);
 const row=s.sourceModel.cii14GeometryReview.coordinateDisagreements[0];assert.equal(row.station,'20');assert.deepEqual(row.anchorIds,['R1:EP1']);assert.deepEqual(row.referenceAnchorIds,['P1:EP2']);assert.ok(Math.abs(row.distanceMm-.01)<1e-10);
 const {sketchReadiness}=await import('../src/sketcher/adapters/sketchReadiness.js'),{sketchIssueInventory}=await import('../src/diagnostics/issueInventory.js');
 const snapshot=JSON.stringify(s),readiness=sketchReadiness(s),issue=sketchIssueInventory(readiness,s,'FULL_MODEL').find(x=>x.code==='CII14_STATION_COORDINATE_CONFLICT');
 assert.equal(issue.owner,'Sketcher TopoFix');assert.equal(issue.currency,'CURRENT');assert.equal(issue.entity.id,b.startNode);assert.equal(readiness.analysisStatus,'HOLD');assert.equal(JSON.stringify(s),snapshot);
});
test('source conflict transfers as exact diagnostic to Calc Error Check, never an edit',async()=>{
 const g=graph();g.anchors.find(a=>a.id==='R1:EP1').point.x=100.01;
 const raw=toUxmlXml(g),s=prepareSourceImport('uxml',raw),before=JSON.stringify(s),input=buildSketchAnalysisInput(s);
 const d=input.settings.sourceDiagnostics.find(x=>x.code==='CII14_STATION_COORDINATE_CONFLICT');assert.ok(d);
 const {buildErrorCheck}=await import('../src/3d-analysis/model/errorCheck.js');
 const state={nodes:input.nodes,segments:input.segments,importDiagnostics:input.settings.sourceDiagnostics,sourceCriticalHolds:input.settings.sourceCriticalHolds,verticalAxis:'Z',calcMethod:'PER_LEG',params:{},analysisRevision:5};
 const issue=buildErrorCheck(state).issues.find(x=>x.code===d.code);
 assert.equal(issue.owner,'Sketcher TopoFix');assert.equal(issue.repair.mode,'GRAPHICAL_REVIEW');assert.equal(issue.entity.id,d.data.nodeId);assert.equal(JSON.stringify(s),before);assert.equal(s.sourceModel.rawText,raw);
});
test('CII14 per-record source support issue routes to exact mapper record and retains immutable original law',async()=>{
 const raw=toUxmlXml(graph()),s=prepareSourceImport('uxml',raw),before=JSON.stringify(s),input=buildSketchAnalysisInput(s);
 const d=input.settings.sourceDiagnostics.find(x=>x.code==='CII14_SUPPORT_REVIEW_REQUIRED'&&x.data.sourceRecordId==='SUP');
 assert.ok(d);assert.equal(d.data.custodyStatus,'CONNECTED');
 const {sketchReadiness}=await import('../src/sketcher/adapters/sketchReadiness.js'),{sketchIssueInventory}=await import('../src/diagnostics/issueInventory.js');
 const issue=sketchIssueInventory(sketchReadiness(s),s,'FULL_MODEL').find(x=>x.code===d.code);
 assert.equal(issue.owner,'Sketcher Support Mapper');assert.equal(issue.evidence.sourceRecordId,'SUP');assert.equal(issue.entity.id,d.data.nodeId);assert.equal(issue.repair.mode,'SOURCE_REVIEW_REQUIRED');
 const {buildSupportReview}=await import('../src/sketcher/commands/supportMapper.js');const row=buildSupportReview(s).find(x=>x.recordId==='SUP');assert.equal(row.declared.gap,2);assert.equal(row.declared.frictionCoefficient,.3);assert.equal(row.declared.direction,'Z');assert.equal(row.decision,null);assert.equal(JSON.stringify(s),before);
 assert.ok(input.settings.sourceCriticalHolds.includes(CII14_REVIEW_HOLD));
});
