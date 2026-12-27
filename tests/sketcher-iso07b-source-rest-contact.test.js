import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';import {fromUxmlXml,toUxmlXml} from '../src/core/pcd/pcdApi.js';import {uxmlToCanonical} from '../src/core/geometry/adapters/uxmlToCanonical.js';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';import {lastBackgroundRun,lastCodeStressRun} from '../src/3d-analysis/store/runAnalysis.js';import {authoredMechanicsHolds} from '../src/3d-analysis/store/authoredMechanicsHold.js';
const root='tests/fixtures/uxml/source-contact-reference/',raw=gap=>fs.readFileSync(root+'pts-exact-tip-rest-gap-'+gap+'.uxml','utf8');
const near=(a,b,tol=1e-7)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),`${a} != ${b}`);
async function setup(text){const p=prepareSourceImport('uxml',text);assert.ok(useSketchStore.getState().applySourceImport(p));assert.ok(pushSketchToCalc());await lastBackgroundRun();await lastCodeStressRun();return {p,s:useAnalysisStore.getState()};}
test('actual original source PTS writer frictionless terminal REST bearing and open states preserved through native Calc',async()=>{
 for(const [label,gap,sourceReaction,sourceTip,sourceMoment] of [['0p25',.25,121.23597423888012,-.25,-233.90539215904352],['1',1,0,-.7779803940793205,-476.3773406368044]]){
  const text=raw(label),{p,s}=await setup(text);assert.equal(p.nodes.U3.frictionFactor,0);assert.equal(s.nodes.U3.frictionFactor,0);assert.equal(s.nodes.U3.gap_mm,gap);assert.equal(s.archivedSourceSketch.document.sourceModel.rawText,text);assert.deepEqual(authoredMechanicsHolds(s),[]);assert.equal(s.importPreview,false);
  const c=s.supportLoads.loadCases.cases.find(x=>x.id==='SUS'),tip=c.rows.find(r=>r.nodeId==='U3'),anchor=c.rows.find(r=>r.nodeId==='U1');
  assert.equal(c.status,'CALCULATED');assert.equal(c.contactConverged,true);assert.equal(tip.frictionLimit_N,0);assert.equal(tip.gap_mm,gap);
  const E=s.params.E_psi*.006894757293168,D=114.3,d=102.26,L=2000,A=Math.PI/4*(D**2-d**2),Ai=Math.PI/4*d**2,I=Math.PI/64*(D**4-d**4),W=(7850*A+1000*Ai)*L*1e-9*9.80665,w=W/L,free=w*L**4/(8*E*I),R=Math.max(0,(free-gap)*3*E*I/L**3);
  near(E,203395.340148456);near(tip.F_N.Z,R);near(tip.F_N.Z,sourceReaction);near(tip.move_mm.Z,-Math.min(free,gap));near(tip.move_mm.Z,sourceTip);near(tip.clearance_mm,Math.max(0,gap-free));near(anchor.F_N.Z,W-R);near(anchor.M_Nm.Y,-(W*L/2-R*L)/1000);near(anchor.M_Nm.Y,sourceMoment);assert.equal(tip.state,R>0?'holding':'lifted off');
 }
});
test('explicit zero is preserved by direct canonical support extras; nonzero/ambiguous friction remains HOLD',async()=>{
 const text=raw('0p25'),direct=uxmlToCanonical(text,{verticalAxis:'Z'});assert.equal(direct.supportExtras.U3.frictionFactor,0);
 const g=fromUxmlXml(text),support=g.supports.find(x=>x.componentId==='SUP_N3');assert.ok(support);assert.equal(support.restraint.frictionCoefficient,0);
 support.restraint.frictionCoefficient=.15;const {p,s}=await setup(toUxmlXml(g));assert.equal(p.nodes.U3.frictionFactor,undefined);assert.ok(authoredMechanicsHolds(s).some(x=>x.includes('declared friction')));assert.equal(s.importPreview,true);
 const missing=fromUxmlXml(text);delete missing.supports.find(x=>x.componentId==='SUP_N3').restraint.frictionCoefficient;assert.equal(prepareSourceImport('uxml',toUxmlXml(missing)).nodes.U3.frictionFactor,undefined);
 const compound=fromUxmlXml(text);compound.supports.find(x=>x.componentId==='SUP_N3').restraint.additionalRestraints=[{kind:'GUIDE',frame:'PIPE',direction:'LATERAL',unilateral:false,gap:3,stiffness:null}];const bad=prepareSourceImport('uxml',toUxmlXml(compound));assert.equal(bad.nodes.U3.frictionFactor,undefined);
 const privateRecord=fromUxmlXml(text),cmp=privateRecord.components.find(x=>x.id==='SUP_N3');cmp.rawAttributes['ENGINEERING-RESTRAINTS']=JSON.stringify([{kind:'REST',frame:'GLOBAL',direction:'Z',unilateral:true,gap:.25,stiffness:null,frictionCoefficient:.2}]);assert.equal(prepareSourceImport('uxml',toUxmlXml(privateRecord)).nodes.U3.frictionFactor,undefined);
});
