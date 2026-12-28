import test from 'node:test';import assert from 'node:assert/strict';
import {graph} from './fixtures/uxml/cii14-compound-vector-control.mjs';
import {toUxmlXml} from '../src/core/pcd/pcdApi.js';import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';import {buildSupportReview,previewSupportDecision,createSupportDecision} from '../src/sketcher/commands/supportMapper.js';import {cii14CompoundSideReview} from '../src/sketcher/commands/cii14ContactGapReview.js';
test('exact sloped source carrier exposes signed faces, refuses null/clearanced side law and cardinal substitution',()=>{
 const raw=toUxmlXml(graph()),state=prepareSourceImport('uxml',raw),rows=buildSupportReview(state).filter(r=>r.recordId==='SUP');
 assert.equal(rows.length,3);const g=rows.find(r=>r.kind==='GUIDE'),s=rows.find(r=>r.kind==='LINESTOP');
 assert.equal(g.cii14CompoundSideReview.status,'HOLD');assert.equal(g.cii14CompoundSideReview.rawGap,null);assert.deepEqual(g.cii14CompoundSideReview.positiveNormal,[0,1,0]);assert.equal(g.cii14CompoundSideReview.sourceSegmentId,'P2:SEG');
 assert.equal(s.cii14CompoundSideReview.status,'HOLD');assert.equal(s.cii14CompoundSideReview.rawGap,1);assert.ok(Math.abs(s.cii14CompoundSideReview.positiveNormal[2]-.0049999375)<1e-8);assert.equal(s.cii14CompoundSideReview.cardinal,false);
 assert.throws(()=>createSupportDecision(g,'accept'),/no blank-to-zero assignment/);
 assert.throws(()=>previewSupportDecision(s,{kind:'LINESTOP',sense:'two-way',host:'P2:SEG',axis:'X',gap:0,friction:0,stiffness:null}),/outside native cardinal/);
 assert.equal(state.sourceModel.cii14GeometryReview.analysisRelease,'BLOCKED');assert.equal(state.sourceModel.rawText,raw);
});
test('compound side frame is not guessed from ambiguous candidates, unknown station or full rigid stick lock',()=>{
 const g=graph(),s=g.supports[0];s.hostCandidates.push({...s.hostCandidates[0]});
 const state=prepareSourceImport('uxml',toUxmlXml(g));const row=buildSupportReview(state).find(r=>r.kind==='GUIDE');assert.equal(row.cii14CompoundSideReview.positiveNormal,null);assert.match(row.cii14CompoundSideReview.reason,/unique explicit/);
 const original=g.supports[0].restraint,guide={...original.additionalRestraints[0],gap:0},stop={...original.additionalRestraints[1],gap:0},base={declared:guide,compoundRows:[original,guide,stop],upAxis:'Z',hosts:[{id:'host',axis:[1,0,0],point:[100,0,0]}],attachments:[{hostCandidates:[{confidence:'EXPLICIT_ENGINEERING',segmentId:'host',stationMm:0}]}],sourceSegments:new Map([['host',{type:'PIPE_AXIS'}]]),station:[0,0,0]};
 assert.match(cii14CompoundSideReview(base).reason,/indeterminate/);
 assert.match(cii14CompoundSideReview({...base,attachments:[{hostCandidates:[{confidence:'EXPLICIT_ENGINEERING',segmentId:'host',stationMm:11}]}]}).reason,/differs/);
});
