import test from 'node:test';
import assert from 'node:assert/strict';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {lastBackgroundRun,lastCodeStressRun} from '../src/3d-analysis/store/runAnalysis.js';
import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';
import {reviewNodeLimits,reviewElbowPeaks,reviewGaps,reviewLiftOff,clashRequest,reviewDoc,reviewCsv} from '../src/sketcher/review/sketchReview.js';
import {runClashReview} from '../src/sketcher/review/clashReview.js';
const p={type:'PIPE',od_mm:100,wall_mm:5,material:'A106-B',insulation:{thickness_mm:0},operating:{designTemperature_C:100,designPressure_barg:1}};
const fixture=()=>({version:1,projectFrame:{upAxis:'Z',lengthUnit:'mm'},nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[3000,0,0],type:'free'},C:{pos:[3000,3000,0],type:'anchor'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:p},{id:'Q',startNode:'B',endNode:'C',properties:p}],sourceModel:null});
async function setup(){
 assert.ok(useSketchStore.getState().applyNativeDocument(fixture()));useAnalysisStore.setState({calcMethod:'CODE_PCD',supportLoadMethod:'LOAD_CASES_PCD'});
 assert.ok(pushSketchToCalc());await lastBackgroundRun();await lastCodeStressRun();
 return [useSketchStore.getState(),useAnalysisStore.getState()];
}
test('ISO01 actual current native node-limit signed component, zero, unavailable and stale cases',async()=>{
 const [s,c]=await setup(),raw=c.supportLoads.loadCases.cases.find(r=>r.id==='OPE').nodeDisplacements;
 const review=reviewNodeLimits(s,c,'OPE',{X:{threshold:'0',mode:'magnitude'},Y:{threshold:'0',mode:'magnitude'},Z:{threshold:'0',mode:'magnitude'}});
 assert.equal(review.status,'REVIEW_DIAGNOSTIC');assert.equal(review.evaluated,3);assert.equal(review.missing,0);
 const expected=Object.entries(raw).filter(([_,d])=>['dx_mm','dy_mm','dz_mm'].some(k=>Math.abs(d[k])>0)).map(([id])=>id).sort();
 assert.deepEqual(review.rows.map(r=>r.id).sort(),expected);
 assert.equal(reviewNodeLimits(s,c,'EXP',{X:{threshold:0,mode:'magnitude'}}).status,'NOT_ASSESSED');
 assert.equal(reviewNodeLimits(s,c,'OPE',{X:{threshold:'',mode:'magnitude'}}).status,'NOT_ASSESSED');
 assert.equal(reviewNodeLimits(s,c,'OPE',{X:{threshold:'-1',mode:'magnitude'}}).status,'NOT_ASSESSED');
 assert.equal(reviewNodeLimits(s,{...c,inputReceipt:{...c.inputReceipt,status:'stale'}},'OPE',{X:{threshold:0,mode:'magnitude'}}).status,'NOT_ASSESSED');
 const reviewNegative=reviewNodeLimits(s,c,'OPE',{X:{threshold:0,mode:'negative'}});assert.deepEqual(reviewNegative.rows.map(r=>r.id).sort(),Object.entries(raw).filter(([_,d])=>d.dx_mm<0).map(([id])=>id).sort());
});
test('ISO01 source-independent raw and authored gap side inventory, explicit zero, CSV injection protection',()=>{
 const s=fixture();s.nodes.B.meta={authoredSupport:{status:'HOLD',law:{version:2,rows:[{id:'R1',kind:'REST',axis:'Z',negativeGap_mm:0,positiveGap_mm:null},{id:'R2',kind:'GUIDE',axis:'Y',negativeGap_mm:2,positiveGap_mm:null}]}},uxmlSupportRecords:[{componentId:'S-05',rows:[{kind:'GUIDE',frame:'PIPE',direction:'LATERAL',gap:3}]}]};
 const r=reviewGaps(s,'Z'),b=r.rows.filter(x=>x.nodeId==='B');
 assert.equal(b.length,5);assert.equal(b[0].gapMm,0);assert.match(b[1].detail,/Declared free/);assert.equal(b[2].gapMm,2);assert.match(b[3].detail,/Unset/);assert.match(b[4].detail,/side not inferred/);assert.equal(b[4].gapMm,3);
 assert.match(reviewCsv({basis:'=SUM(1)',rows:[{id:'@unsafe',detail:'-1'}]}),/"'=SUM\(1\)"|"'@unsafe"/);
});
test('ISO01 finite actual straight-envelope screening: exact spacing, unknown insulation and bounded pair checks',()=>{
 const doc={nodes:{A:{pos:[0,0,0]},B:{pos:[1000,0,0]},C:{pos:[0,110,0]},D:{pos:[1000,110,0]},E:{pos:[0,400,0]},F:{pos:[1000,400,0]},G:{pos:[0,20,0]},H:{pos:[1000,20,0]}},segments:[{id:'P',startNode:'A',endNode:'B',properties:p},{id:'Q',startNode:'C',endNode:'D',properties:p},{id:'R',startNode:'E',endNode:'F',properties:p},{id:'U',startNode:'G',endNode:'H',properties:{type:'PIPE',od_mm:100}}]};
 const r=runClashReview(clashRequest(doc,{}, {caseId:'DRAWN',clearanceMm:20}));
 assert.equal(r.drawn.checked,3);assert.equal(r.missing,1);assert.deepEqual(r.rows.map(x=>x.ids),[['P','Q']]);assert.ok(Math.abs(r.rows[0].drawnMm-10)<1e-10);
 assert.equal(r.drawn.uncovered[0].id,'U');
 const bare=runClashReview(clashRequest(doc,{}, {caseId:'DRAWN',allowBare:true,clearanceMm:20}));
 assert.equal(bare.drawn.checked,4);assert.ok(bare.drawn.insulationAssumed.includes('U'));assert.ok(bare.rows.some(x=>x.ids.includes('U')&&x.drawnMm<0));
 assert.throws(()=>runClashReview(clashRequest(doc,{}, {caseId:'DRAWN',clearanceMm:20}),0),/budget exceeded/);
 assert.throws(()=>clashRequest(doc,{}, {caseId:'OPE',clearanceMm:20}),/current settled/);
});
test('ISO01 physical circular arc geometry refused if distorted; actual as-drawn bend eligible, no fabricated deformed interior peak',()=>{
 const sketch={nodes:{A:{pos:[1000,0,0]},B:{pos:[0,1000,0]}},segments:[{id:'BEND',startNode:'A',endNode:'B',properties:{...p,type:'ELBOW',sourceElbowArc:{center:[0,0,0],arrival:[1000,0,0],departure:[0,1000,0],radius:1000,sweep:Math.PI/2}}}]};
 const doc=reviewDoc(sketch);assert.deepEqual(doc.uncovered,[]);assert.ok(doc.segments[0].meta.arc);
 const r=runClashReview(clashRequest(sketch,{}, {caseId:'DRAWN',clearanceMm:0}));assert.equal(r.drawn.checked,1);
 const bad={...sketch,nodes:{...sketch.nodes,B:{pos:[0,900,0]}}};assert.match(reviewDoc(bad).uncovered[0].reason,/pose unavailable/);
});
test('ISO01 lift-off refuses unbound and unconfirmed contact, no synthetic zero',async()=>{
 const [s,c]=await setup();assert.equal(reviewLiftOff(s,{},'OPE','SUS').status,'NOT_ASSESSED');const r=reviewLiftOff(s,c,'OPE','SUS');assert.equal(r.rows.length,0);assert.ok(['NOT_ASSESSED','REVIEW_DIAGNOSTIC'].includes(r.status));
});
test('ISO01 actual native open one-way bearing uses converged case state and exact positive clearance; not an invented active report',async()=>{
 const f=fixture();f.nodes={A:{pos:[0,0,0],type:'anchor'},B:{pos:[3000,0,0],type:'support',supportType:'support',restraint:{z:true},gap_mm:30,frictionFactor:0}};f.segments=[{id:'P',startNode:'A',endNode:'B',properties:p}];
 assert.ok(useSketchStore.getState().applyNativeDocument(f));useAnalysisStore.setState({calcMethod:'CODE_PCD',supportLoadMethod:'LOAD_CASES_PCD'});assert.ok(pushSketchToCalc());await lastBackgroundRun();await lastCodeStressRun();
 const s=useSketchStore.getState(),c=useAnalysisStore.getState();const native=c.supportLoads.loadCases.cases.find(r=>r.id==='OPE').rows.find(r=>r.nodeId==='B');const r=reviewLiftOff(s,c,'OPE','SUS');
 assert.equal(r.rows.length,1);assert.equal(r.rows[0].nodeId,'B');assert.equal(r.rows[0].state,'Already open');assert.equal(r.rows[0].reactionN,0);assert.ok(r.rows[0].clearanceMm>0);assert.equal(r.rows[0].clearanceMm,native.clearance_mm);
 const invalid={...c,inputReceipt:{...c.inputReceipt,status:'stale'}};assert.equal(reviewLiftOff(s,invalid,'OPE','SUS').rows.length,0);
});
test('ISO01 actual native settled displacement and rotations supply true 1× deformed straight review; unavailable cases refuse',async()=>{
 const [s,c]=await setup(),r=runClashReview(clashRequest(s,c,{caseId:'OPE',clearanceMm:0}));assert.equal(r.caseId,'OPE');assert.equal(r.drawn.checked,2);assert.equal(r.deformed.checked,2);assert.equal(r.fingerprint,c.inputReceipt.fingerprint);
 assert.throws(()=>clashRequest(s,c,{caseId:'EXP',clearanceMm:0}),/current settled/);
});
