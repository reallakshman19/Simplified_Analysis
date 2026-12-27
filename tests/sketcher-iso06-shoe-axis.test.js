import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {fromUxmlXml,toUxmlXml} from '../src/core/pcd/pcdApi.js';import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {buildSupportReview,createSupportDecision,applyReviewedSupports} from '../src/sketcher/commands/supportMapper.js';import {routeDirection,exactRouteTarget,signedCardinalDirection} from '../src/sketcher/commands/routeStation.js';
const raw=fs.readFileSync('tests/fixtures/uxml/editor-wt01-c2.uxml','utf8').replace(/^\s*<\?xml[^>]*\?>\s*/i,'');
function shoe(kind='REST',conflict=false){
 const graph=fromUxmlXml(raw),c=graph.components.find(x=>x.id==='S-01'),s=graph.supports.find(x=>x.componentId===c.id);
 s.supportKind='SHOE';s.restraint={};Object.assign(c.rawAttributes,{TYPE:kind,KIND:conflict?'GUIDE':kind,supportType:kind,'SUPPORT-KIND':'SHOE',SUPPORT_KIND:'SHOE'});delete c.rawAttributes['ENGINEERING-RESTRAINTS'];
 return prepareSourceImport('uxml',toUxmlXml(graph),{verticalAxis:'Z'});
}
const row=s=>buildSupportReview(s,'Z').find(x=>x.recordId==='S-01');
test('ISO05B exact imported SHOE station: declared intent only, explicit gap/friction, retained source and mapped Rest',()=>{
 const s=shoe(),r=row(s);assert.equal(r.shoe.kind,'REST');assert.equal(r.shoe.error,null);
 assert.throws(()=>createSupportDecision(r,'accept'),/explicit/);
 assert.throws(()=>createSupportDecision(r,'override',{kind:'REST',sense:'one-way',gap:null,friction:.15}),/explicit/);
 const override={kind:'REST',sense:'one-way',gap:2.5,friction:.15,stiffness:null},decision=createSupportDecision(r,'override',override);
 s.sourceModel.supportMapping={decisions:{[r.key]:decision},rules:[]};const projected=applyReviewedSupports(s,'Z');assert.equal(projected.nodes[r.nodeId].gap_mm,2.5);assert.equal(projected.nodes[r.nodeId].frictionFactor,.15);assert.equal(projected.nodes[r.nodeId].restraint.z,true);assert.equal(s.nodes[r.nodeId].type,'free');
 const moved={...s,nodes:{...s.nodes,[r.nodeId]:{...s.nodes[r.nodeId],pos:s.nodes[r.nodeId].pos.map((v,i)=>v+(i===2?.01:0))}}};assert.equal(applyReviewedSupports(moved,'Z').projected.length,0);
});
test('ISO05B source shoe conflict and guide with gap refuse; no inferred fixed contact',()=>{
 const conflict=row(shoe('REST',true));assert.match(conflict.shoe.error,/inconsistent/);assert.throws(()=>createSupportDecision(conflict,'override',{kind:'REST',sense:'one-way',gap:0,friction:0}));
 const r=row(shoe('GUIDE'));assert.equal(r.shoe.error,null);assert.throws(()=>createSupportDecision(r,'override',{kind:'GUIDE',sense:'two-way',gap:3,friction:0}),/unmodelled gap/);
 assert.ok(createSupportDecision(r,'override',{kind:'GUIDE',sense:'two-way',gap:0,friction:0}));
});
test('ISO06 signed dominant cardinal explicit choice, no branch or equal-axis guess',()=>{
 assert.deepEqual(signedCardinalDirection([-.8,.6,0]),[-1,0,0]);assert.equal(signedCardinalDirection([1,1,0]),null);
 const s={nodes:{A:{pos:[0,0,0]},B:{pos:[-8,6,0]},C:{pos:[-10,4,0]}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE'}}]};
 const evaluate=(state,axis)=>exactRouteTarget({text:'100',inputMode:'axis',axis,start:state.nodes.B.pos,direction:routeDirection(state,'B')});
 assert.deepEqual(evaluate(s,'AUTO_CARDINAL'),[-108,6,0]);assert.deepEqual(evaluate(s,'AUTO'),[-88,66,0]);
 assert.equal(evaluate({...s,segments:[...s.segments,{id:'Q',startNode:'B',endNode:'C',properties:{type:'PIPE'}}]},'AUTO_CARDINAL'),null);
});
import {previewSourceShoeFaces,commitSourceShoeFaces} from '../src/sketcher/commands/sourceShoeFaces.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
test('source guide interior exact signed input review; asymmetric faces retained, never hard fixed',()=>{
 const orig=shoe('GUIDE'),s={...orig,interactionMode:'edit',modelRevision:1,interactionEpoch:1,history:{past:[],future:[]}},r=row(s);
 const p=previewSourceShoeFaces(s,'S-01','Z',2.5,3,.15);assert.ok(p,JSON.stringify(r.hosts));
 assert.deepEqual(p.receipt.faces.map(f=>[f.sign,f.gapMm,f.frictionCoefficient]),[[1,2.5,.15],[-1,3,.15]]);
 const tx=commitSourceShoeFaces(s,p);assert.ok(tx);assert.equal(tx.nodes[r.nodeId].type,'free');assert.deepEqual(tx.nodes[r.nodeId].pos,s.nodes[r.nodeId].pos);
 const h=buildSketchAnalysisInput({...s,...tx});assert.equal(h.settings.deferRun,true);assert.ok(h.settings.sourceCriticalHolds.some(m=>m.includes('Signed source SHOE')));
 assert.equal(commitSourceShoeFaces({...s,modelRevision:2},p),null);assert.equal(previewSourceShoeFaces(s,'S-01','Z',null,3,.15),null);
 const changed=structuredClone(s);changed.nodes[r.nodeId].pos[0]+=.1;assert.equal(previewSourceShoeFaces(changed,'S-01','Z',2.5,3,.15),null);
});
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {withRunsPaused} from '../src/3d-analysis/store/runAnalysis.js';
import {authoredMechanicsHolds} from '../src/3d-analysis/store/authoredMechanicsHold.js';
test('signed guide evidence reaches Calc without native restraint',()=>{
 const s={...shoe('GUIDE'),interactionMode:'edit',modelRevision:1,interactionEpoch:1,history:{past:[],future:[]}},r=row(s),tx=commitSourceShoeFaces(s,previewSourceShoeFaces(s,'S-01','Z',2.5,3,.15));
 const handoff=buildSketchAnalysisInput({...s,...tx});
 withRunsPaused(()=>useAnalysisStore.getState().importFromSketcher(handoff.nodes,handoff.segments,handoff.settings));
 const calc=useAnalysisStore.getState(),n=calc.nodes[r.nodeId];
 assert.deepEqual(n.rawProperties.sketcherSourceMeta.reviewedShoeFaces.faces,tx.sourceModel.shoeFaceReviews['S-01'].faces);
 assert.equal(n.type,'free');assert.ok(authoredMechanicsHolds(calc).some(x=>x.includes('Signed source SHOE')));
});
import {reviewGaps} from '../src/sketcher/review/sketchReview.js';
test('signed source SHOE gap inventory explicitly shows both verified input faces and stale state',()=>{
 const s={...shoe('GUIDE'),interactionMode:'edit',modelRevision:1,interactionEpoch:1,history:{past:[],future:[]}},tx=commitSourceShoeFaces(s,previewSourceShoeFaces(s,'S-01','Z',2.5,3,.15)),m={...s,...tx};
 const rows=reviewGaps(m,'Z').rows.filter(r=>r.source==='Source signed review');assert.deepEqual(rows.map(r=>r.gapMm),[2.5,3]);assert.ok(rows.every(r=>r.detail.includes('HOLD')));
 const q=structuredClone(m);q.nodes[tx.sourceModel.shoeFaceReviews['S-01'].nodeId].pos[0]+=.1;
 assert.ok(reviewGaps(q,'Z').rows.filter(r=>r.source==='Source signed review').every(r=>r.gapMm===null));
});
