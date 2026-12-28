import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {buildSupportReview,previewSupportDecision,applyReviewedSupports,createSupportDecision} from '../src/sketcher/commands/supportMapper.js';
import {groupSupportReviewInventory} from '../src/sketcher/commands/groupSupportReview.js';
import {previewBulkSupportReview,commitBulkSupportReview} from '../src/sketcher/commands/bulkSupportReview.js';
const setup=f=>({...prepareSourceImport('uxml',fs.readFileSync('tests/fixtures/uxml/'+f,'utf8')),interactionMode:'edit',modelRevision:1,interactionEpoch:1,history:{past:[],future:[]}});
test('original pinned actual source group rest fixture: 2 identical μ=.3 rest stations and one held 3mm directional gap; previously assigned working restraints are not overwritten',()=>{
 const s=setup('pts-source-group-rests.uxml'),groups=groupSupportReviewInventory(s,'Z').groups,rest=groups.find(g=>g.label==='REST'),compound=groups.find(g=>g.label.includes('GUIDE'));
 assert.equal(rest.stationCount,2);assert.equal(rest.basis[0].friction,.3);assert.equal(rest.basis[0].gap,0);assert.equal(rest.eligible,false);assert.equal(compound.eligible,false);assert.equal(compound.basis.find(r=>r.kind==='GUIDE').gap,3);
 // Explicitly cleared working assignments; source custody and raw rows unchanged.
 const original=structuredClone(s.sourceModel);for(const id of ['U1','U2','U3']){const n=s.nodes[id];s.nodes[id]={...n,type:'free',supportType:'free',support:null,restraint:{}};}
 const inv=groupSupportReviewInventory(s,'Z'),g=inv.groups.find(r=>r.eligible);assert.deepEqual(g.nodes,['U1','U2']);assert.deepEqual(g.keys,['["SUP_N1",0]','["SUP_N2",0]']);
 assert.equal(inv.groups.find(r=>r.label.includes('GUIDE')).eligible,false);
 const p=previewBulkSupportReview(s,g.keys,'accept','Z');assert.ok(p.ok,p.error);const t=commitBulkSupportReview(s,p,'Z');assert.equal(t.history.past.length,1);assert.deepEqual(t.sourceModel.records,original.records);assert.equal(t.sourceModel.rawText,original.rawText);
 const mapped=applyReviewedSupports({...s,...t},'Z');assert.equal(mapped.projected.length,2);for(const id of g.nodes){assert.equal(mapped.nodes[id].frictionFactor,.3);assert.equal(mapped.nodes[id].gap_mm,0);}assert.equal(mapped.nodes.U3.type,'free');
 assert.equal(commitBulkSupportReview({...s,modelRevision:2},p,'Z'),null);assert.equal(commitBulkSupportReview(s,p,'Y'),null);
});
test('actual BM1 anchors group across separate stations; unknown contact input group remains HOLD',()=>{
 const s=setup('lfea-bm1-drawing.uxml'),groups=groupSupportReviewInventory(s,'Z').groups;
 const anchor=groups.find(g=>g.label==='ANCHOR');assert.equal(anchor.stationCount,2);assert.ok(anchor.eligible);const p=previewBulkSupportReview(s,anchor.keys,'accept','Z');assert.ok(p.ok,p.error);const t=commitBulkSupportReview(s,p,'Z');assert.deepEqual(applyReviewedSupports({...s,...t},'Z').projected.map(r=>r.nodeId),['U13','U16']);
 assert.ok(groups.filter(g=>g.label.includes('REST')).every(g=>!g.eligible));
});
test('friction aliases conflict refused; prior receipt from pre-alias version becomes stale',()=>{
 const s=setup('pts-source-group-rests.uxml');s.nodes.U1={...s.nodes.U1,type:'free',supportType:'free',support:null,restraint:{}};
 let row=buildSupportReview(s,'Z').find(r=>r.recordId==='SUP_N1');assert.equal(row.values.friction,.3);assert.equal(previewSupportDecision(row).frictionFactor,.3);
 const binding=JSON.stringify(JSON.parse(row.binding).slice(0,-1)),old={...s,sourceModel:{...s.sourceModel,supportMapping:{decisions:{[row.key]:{action:'accept',binding}}}}};
 assert.equal(buildSupportReview(old,'Z').find(r=>r.key===row.key).stale,true);assert.equal(applyReviewedSupports(old,'Z').projected.length,0);
 assert.throws(()=>createSupportDecision({...row,frictionConflict:true},'accept'),/Conflicting/);
});
