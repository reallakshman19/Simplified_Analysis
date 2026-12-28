import test from 'node:test';import assert from 'node:assert/strict';
import {fittingGraph} from './fixtures/uxml/cii14-fitting-review-control.mjs';
import {toUxmlXml} from '../src/core/pcd/pcdApi.js';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {cii14FittingRows,previewCii14Fitting,commitCii14Fitting} from '../src/sketcher/adapters/cii14FittingReview.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {CII14_REVIEW_HOLD} from '../src/core/geometry/adapters/cii14GeometryReview.js';
const state=(g=fittingGraph())=>({...prepareSourceImport('uxml',toUxmlXml(g)),interactionMode:'edit',modelRevision:1,interactionEpoch:1,history:{past:[],future:[]}});
test('EF04 exact original point fitting selected preview, explicit guarded commit, immutable raw and source records, analysis HOLD',()=>{
 const s=state(),before=JSON.stringify(s),rows=cii14FittingRows(s);assert.equal(rows.length,1);assert.deepEqual(rows[0].tangentLengths,[100,100]);assert.equal(rows[0].radiusMm,100);
 const pi=previewCii14Fitting(s,'SyntheticBend');assert.equal(pi.ok,true,pi.reason);assert.equal(pi.receipt.arcLengthMm,Math.PI*50);assert.deepEqual(pi.receipt.members.map(m=>[m.oldLengthMm,m.newLengthMm]),[[300,200],[300,200]]);assert.equal(JSON.stringify(s),before);
 assert.equal(commitCii14Fitting({...s,modelRevision:2},pi),null);
 const t=commitCii14Fitting(s,pi);assert.ok(t);assert.equal(t.segments.length,3);assert.equal(Object.keys(t.nodes).length,4);assert.equal(t.sourceModel.rawText,s.sourceModel.rawText);assert.deepEqual(t.sourceModel.records,s.sourceModel.records);assert.equal(t.sourceModel.cii14GeometryReview.analysisRelease,'BLOCKED');assert.equal(t.history.past.length,1);assert.equal(JSON.stringify(s),before);
 assert.ok(buildSketchAnalysisInput({...s,...t}).settings.sourceCriticalHolds.includes(CII14_REVIEW_HOLD));
 assert.equal(cii14FittingRows({...s,...t})[0].reviewed,true);
});
test('EF04 missing evidence, mismatched radius, source ownership, protected station or edited pipe refuses preview without mutation',()=>{
 for(const alter of [
 g=>{g.components.find(c=>c.id==='SyntheticBend').rawAttributes['BEND-RADIUS-MM']=101;},
 g=>{g.components.find(c=>c.id==='P2').rawAttributes['CII-FROM-NODE']=999;},
 g=>{g.anchors.find(a=>a.id==='SyntheticBend:EP2').point.y=301;},
 ]){const g=fittingGraph();alter(g);const s=state(g),before=JSON.stringify(s);assert.equal(previewCii14Fitting(s,'SyntheticBend').ok,false);assert.equal(JSON.stringify(s),before);}
 const s=state(),nodeId=cii14FittingRows(s)[0].nodeId;const protect={...s,nodes:{...s.nodes,[nodeId]:{...s.nodes[nodeId],type:'anchor'}}};assert.equal(previewCii14Fitting(protect,'SyntheticBend').ok,false);
});
test('EF04 changed reviewed fitting is not counted as cleared; source warning persists',()=>{
 const s=state(),p=previewCii14Fitting(s,'SyntheticBend'),t=commitCii14Fitting(s,p);
 const arc=t.segments.at(-1),nodes={...t.nodes,[arc.startNode]:{...t.nodes[arc.startNode],pos:[199,0,0]}};const edited={...s,...t,nodes};
 assert.equal(cii14FittingRows(edited)[0].reviewed,false);
 const report=buildSketchAnalysisInput(edited);assert.ok(report.settings.sourceDiagnostics.some(d=>d.code==='CII14_FITTING_REVIEW_REQUIRED'&&d.message.includes('changed')));assert.ok(report.settings.sourceCriticalHolds.includes(CII14_REVIEW_HOLD));
});
