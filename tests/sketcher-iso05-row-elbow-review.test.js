import test from 'node:test';import assert from 'node:assert/strict';
import {cornerFittingRows,previewCornerDecision,commitCornerDecision,cornerCatalogueQuery,previewRowElbow,commitRowElbow} from '../src/sketcher/commands/cornerFittingReview.js';
import {swapGraphPatch} from '../src/sketcher/commands/graphPatchHistory.js';
import {sketchReadiness} from '../src/sketcher/adapters/sketchReadiness.js';import {sketchIssueInventory} from '../src/diagnostics/issueInventory.js';
const prop={type:'PIPE',nps:8,bore:200,od_mm:219.1,wall_mm:8.18,material:'Carbon Steel',schedule:'40'};
const state=(p=[1200,1200,0])=>({nodes:{N1:{pos:[-1000,0,0],type:'anchor'},N2:{pos:[0,0,0],type:'free'},N3:{pos:p,type:'free'}},segments:[{id:'S1',startNode:'N1',endNode:'N2',properties:{...prop,lineId:'RUN-A'}},{id:'S2',startNode:'N2',endNode:'N3',properties:{...prop,lineId:'RUN-B'}}],sourceModel:null,interactionMode:'edit',modelRevision:1,interactionEpoch:1,history:{past:[],future:[]},selectedItems:{nodes:[],segments:[]}});
const hit={query:{componentType:'ELBOW_90',nps:8,schedule:'40'},row:{componentType:'ELBOW_90',angle_deg:90,dn:200,od_mm:219.1,c2e_mm:305},source:'explicit geometry verification control'};
test('original source line change and selected turn: one explicit line owner, exact tangent takeout and Undo/Redo, short leg refusal',()=>{
 const s=state();assert.equal(cornerFittingRows(s)[0].angle,45);assert.match(cornerCatalogueQuery(s,'N2').message,/Line No changes/);
 const turn=state([0,1200,0]),before=structuredClone(turn);assert.match(cornerCatalogueQuery(turn,'N2').message,/Line No changes/);const p=previewRowElbow(turn,'N2',hit,'S2');assert.ok(p.ok,p.message);assert.equal(p.plan.legs[0].retainedLengthMm,695);assert.equal(p.plan.legs[1].retainedLengthMm,895);assert.deepEqual(turn,before);
 const tx=commitRowElbow(turn,p);assert.ok(tx);assert.equal(tx.history.past.length,1);assert.equal(tx.segments.length,3);const bend=tx.segments.find(s=>s.id===tx.selectedSegmentId);assert.equal(bend.properties.lineId,'RUN-B');assert.equal(bend.properties.cornerLineOwnerId,'S2');assert.equal(tx.segments.find(s=>s.id==='S1').properties.lineId,'RUN-A');assert.equal(tx.segments.find(s=>s.id==='S2').properties.lineId,'RUN-B');assert.equal(cornerFittingRows({...turn,...tx}).length,0);
 const undo=swapGraphPatch(tx.nodes,tx.segments,tx.history.past[0]);assert.deepEqual(undo.nodes,before.nodes);assert.deepEqual(undo.segments,before.segments);const redo=swapGraphPatch(undo.nodes,undo.segments,undo.inverse);assert.deepEqual(redo.nodes,tx.nodes);assert.deepEqual(redo.segments,tx.segments);
 const short=state([0,30,0]);assert.match(previewRowElbow(short,'N2',hit,'S2').message,/takeout/);assert.equal(commitRowElbow({...turn,modelRevision:2},p),null);assert.equal(commitRowElbow(turn,{...p,ownerId:'S1'}),null);
});
test('exact Skip/keep, changed-since-review and Reopen retain source/geometry, local fitting warning never qualifies',()=>{
 const s=state(),before=structuredClone(s),r=cornerFittingRows(s)[0];assert.deepEqual(r.legs,['S1','S2']);assert.equal(r.status,'NEEDS_REVIEW');const p=previewCornerDecision(s,'N2','keep','Reviewed routing only');assert.ok(p.ok);assert.deepEqual(s,before);
 const tx=commitCornerDecision(s,p),k={...s,...tx};assert.equal(cornerFittingRows(k)[0].status,'KEPT_AS_DRAWN');assert.equal(k.history.past.length,1);assert.deepEqual(k.segments,s.segments);assert.deepEqual(k.nodes.N2.pos,s.nodes.N2.pos);assert.match(cornerCatalogueQuery(k,'N2').message,/Reopen/);
 const changed={...k,nodes:{...k.nodes,N3:{...k.nodes.N3,pos:[1200,1300,0]}}};assert.equal(cornerFittingRows(changed)[0].status,'CHANGED_SINCE_REVIEW');
 const q=previewCornerDecision(k,'N2','reopen');assert.ok(q.ok);const reopened=commitCornerDecision(k,q);assert.equal(cornerFittingRows({...k,...reopened})[0].status,'NEEDS_REVIEW');assert.equal(commitCornerDecision({...s,interactionMode:'view'},p),null);
 const source={...s,segments:s.segments.map(m=>({...m,properties:{...m.properties,sourceComponentUid:'SRC-'+m.id}})),sourceModel:{records:[{id:'SRC-S1',entityIds:['S1']}]}};
 assert.match(cornerCatalogueQuery(source,'N2').message,/source-owned/);const z=commitCornerDecision(source,previewCornerDecision(source,'N2','keep'));assert.ok(z);assert.deepEqual(z.segments,source.segments);assert.deepEqual(source.sourceModel.records,[{id:'SRC-S1',entityIds:['S1']}]);
 const branch={...s,nodes:{...s.nodes,N4:{type:'free',pos:[0,0,600]}},segments:[...s.segments,{id:'S3',startNode:'N2',endNode:'N4',properties:prop}]};assert.equal(cornerFittingRows(branch).length,0);assert.equal(previewCornerDecision(branch,'N2','keep').ok,false);
});
test('exact warning routes to fitting table and keeps review unassessed',()=>{
 const s=state(),r=sketchReadiness(s,'FULL_MODEL','Z'),issue=sketchIssueInventory(r,s,'FULL_MODEL').find(x=>x.code==='FITTING_CORNER_REVIEW');
 assert.equal(issue.entity.id,'N2');assert.equal(issue.owner,'Sketcher Fitting review');assert.equal(issue.table,'fittings');assert.equal(issue.severity,'WARNING');assert.match(issue.message,/stress unassessed/);
 const tx=commitCornerDecision(s,previewCornerDecision(s,'N2','keep'));const k={...s,...tx},v=sketchIssueInventory(sketchReadiness(k,'FULL_MODEL','Z'),k,'FULL_MODEL').find(x=>x.code==='FITTING_CORNER_REVIEW');assert.match(v.message,/KEPT AS DRAWN/);assert.equal(v.severity,'WARNING');
});
