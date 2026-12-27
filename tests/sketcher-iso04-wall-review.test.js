import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';import {previewReviewedWall,commitReviewedWall,reviewedWallEvidence,calcReviewedWallHold} from '../src/sketcher/commands/reviewedWall.js';import {engineeringRows} from '../src/sketcher/commands/engineeringTable.js';import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';import {withRunsPaused} from '../src/3d-analysis/store/runAnalysis.js';
const raw=fs.readFileSync('tests/fixtures/uxml/editor-wt01-c2.uxml','utf8');
function state(){const s=prepareSourceImport('uxml',raw);return {...s,interactionMode:'edit',modelRevision:1,interactionEpoch:1,selectedSegmentId:s.segments[0].id,history:{past:[],future:[]}};}
test('ISO04B source wall exact reviewed screen and transfer, no raw/source rewrite',()=>{
 const s=state(),id=s.selectedSegmentId,p=previewReviewedWall(s,id,{corrosion_mm:1,millTolerance_pct:12.5});assert.ok(p);assert.ok(Math.abs(p.review.effectiveWall_mm-(8.18*.875-1))<1e-10);
 const tx=commitReviewedWall(s,p);assert.ok(tx);assert.equal(tx.history.past.length,1);const m=tx.segments[0];assert.equal(m.properties.sourceProcess.corrosion_mm,1.5);assert.equal(s.sourceModel.rawText,raw);assert.equal(s.segments[0].properties.reviewedGc3dWall,undefined);assert.equal(engineeringRows({...s,...tx})[0].engineering.wall.corrosion_mm,1);
 const z=useAnalysisStore.getState();withRunsPaused(()=>z.importFromSketcher(tx.nodes,tx.segments,{sourceFormat:'uxml',deferRun:true}));const g=useAnalysisStore.getState().segments.find(e=>e.id===id);
 assert.equal(g.corrosionAllowance_in,1/25.4);assert.equal(g.millTolerance_pct,12.5);assert.equal(calcReviewedWallHold(g,'PER_LEG'),null);assert.match(calcReviewedWallHold(g,'CODE_PCD'),/screening only/);assert.match(calcReviewedWallHold({...g,millTolerance_pct:0},'PER_LEG'),/stale/);
});
test('ISO04B invalid or unbound reviewed wall refuses and zero is explicit',()=>{
 const s=state(),id=s.selectedSegmentId;for(const input of [{corrosion_mm:'',millTolerance_pct:0},{corrosion_mm:100,millTolerance_pct:0},{corrosion_mm:0,millTolerance_pct:100}])assert.equal(previewReviewedWall(s,id,input),null);
 const p=previewReviewedWall(s,id,{corrosion_mm:0,millTolerance_pct:0});assert.ok(p);assert.equal(p.review.effectiveWall_mm,8.18);assert.equal(commitReviewedWall({...s,modelRevision:2},p),null);assert.equal(commitReviewedWall({...s,selectedSegmentId:'wrong'},p),null);
 const tx=commitReviewedWall(s,p),m=tx.segments[0];assert.equal(reviewedWallEvidence({...m.properties,wall_mm:4}).valid,false);
});
