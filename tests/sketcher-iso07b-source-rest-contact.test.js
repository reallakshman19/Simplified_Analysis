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
test('explicit zero is preserved by direct canonical support extras; unreviewed positive/ambiguous friction remains HOLD',async()=>{
 const text=raw('0p25'),direct=uxmlToCanonical(text,{verticalAxis:'Z'});assert.equal(direct.supportExtras.U3.frictionFactor,0);
 const g=fromUxmlXml(text),support=g.supports.find(x=>x.componentId==='SUP_N3');assert.ok(support);assert.equal(support.restraint.frictionCoefficient,0);
 support.restraint.frictionCoefficient=.15;const {p,s}=await setup(toUxmlXml(g));assert.equal(p.nodes.U3.frictionFactor,undefined);assert.ok(authoredMechanicsHolds(s).some(x=>x.includes('declared friction')));assert.equal(s.importPreview,true);
 const missing=fromUxmlXml(text);delete missing.supports.find(x=>x.componentId==='SUP_N3').restraint.frictionCoefficient;assert.equal(prepareSourceImport('uxml',toUxmlXml(missing)).nodes.U3.frictionFactor,undefined);
 const compound=fromUxmlXml(text);compound.supports.find(x=>x.componentId==='SUP_N3').restraint.additionalRestraints=[{kind:'GUIDE',frame:'PIPE',direction:'LATERAL',unilateral:false,gap:3,stiffness:null}];const bad=prepareSourceImport('uxml',toUxmlXml(compound));assert.equal(bad.nodes.U3.frictionFactor,undefined);
 const privateRecord=fromUxmlXml(text),cmp=privateRecord.components.find(x=>x.id==='SUP_N3');cmp.rawAttributes['ENGINEERING-RESTRAINTS']=JSON.stringify([{kind:'REST',frame:'GLOBAL',direction:'Z',unilateral:true,gap:.25,stiffness:null,frictionCoefficient:.2}]);assert.equal(prepareSourceImport('uxml',toUxmlXml(privateRecord)).nodes.U3.frictionFactor,undefined);
});

const positiveRaw=()=>fs.readFileSync(root+'pts-exact-tip-rest-positive.uxml','utf8');
test('original PTS reviewed ideal positive friction source, three independent signed native states',async()=>{
 const text=positiveRaw(),{p}=await setup(text);assert.equal(p.nodes.U3.frictionFactor,.3);
 for(const [T,strain,mode,force,move] of [[70,0,'STICK',0,0],[450,.0026333333333333334,'SLIP',-36.37079227166404,5.266492025289587],[20,-.000295,'SLIP',36.37079227166404,-.5898253586229187]]){
  useAnalysisStore.getState().setLoadCases({install:{value:70,unit:'F'},operating:{value:T,unit:'F'}});
  await lastBackgroundRun();await lastCodeStressRun();const s=useAnalysisStore.getState();
  assert.equal(s.nodes.U3.frictionFactor,.3);assert.deepEqual(authoredMechanicsHolds(s),[]);assert.equal(s.archivedSourceSketch.document.sourceModel.rawText,text);
  const c=s.supportLoads.loadCases.cases.find(x=>x.id==='OPE'),tip=c.rows.find(r=>r.nodeId==='U3'),anchor=c.rows.find(r=>r.nodeId==='U1'),contact=c.contact.states.find(r=>r.nodeId==='U3');
  assert.equal(c.status,'CALCULATED');assert.equal(c.contactConverged,true);assert.equal(contact.mode,mode);
  const E=s.params.E_psi*.006894757293168,D=114.3,d=102.26,L=2000,A=Math.PI/4*(D**2-d**2),Ai=Math.PI/4*d**2,I=Math.PI/64*(D**4-d**4),W=(7850*A+1000*Ai)*L*1e-9*9.80665,R=Math.max(0,(W/L*L**4/(8*E*I)-.25)*3*E*I/L**3),K=E*A/L;
  near(s.params.alpha_in_in_F*s.params.deltaT_F,strain);near(contact.normalReaction_N,R);near(contact.frictionLimit_N,.3*R);near(contact.friction_N[0],force);near(contact.friction_N[0],-Math.sign(strain)*Math.min(K*Math.abs(strain)*L,.3*R));near(tip.move_mm.X,move);near(tip.move_mm.X,strain*L+force/K);near(tip.move_mm.Z,-.25);near(anchor.F_N.X,-force);near(anchor.F_N.Z,W-R);
 }
});
test('only explicit matching original PTS reviewed positive contact rows are projected, including Y-up',async()=>{
 const text=positiveRaw();for(const up of ['Z','Y']){const p=prepareSourceImport('uxml',text,{verticalAxis:up});assert.equal(p.nodes.U3.frictionFactor,.3);assert.equal(p.nodes.U3.meta.uxmlSupportRecords[0].rows[0].direction,up);}
 for(const edit of [
  (r,a)=>delete a['PIPETOOLS-SUPPORT-CLEARANCES'],
  (r,a)=>a['PIPETOOLS-SUPPORT-CLEARANCES']='{',
  (r,a)=>a['PIPETOOLS-SUPPORT-CLEARANCES']=a['PIPETOOLS-SUPPORT-CLEARANCES'].replace('0.25','0.5'),
  (r,a)=>a['PIPETOOLS-SUPPORT-CLEARANCES']=a['PIPETOOLS-SUPPORT-CLEARANCES'].replace('"free"','0'),
  (r,a)=>r.frictionCoefficient=1.1,
  (r,a)=>r.stiffness=50000,
  (r,a)=>r.tangentialStiffnessNPerMm=1000,
  (r,a)=>r.additionalRestraints=[{kind:'GUIDE',frame:'PIPE',direction:'LATERAL',unilateral:false,gap:3,stiffness:null}]
 ]){const graph=fromUxmlXml(text),rec=graph.supports.find(x=>x.componentId==='SUP_N3'),attrs=graph.components.find(x=>x.id==='SUP_N3').rawAttributes;edit(rec.restraint,attrs);assert.equal(prepareSourceImport('uxml',toUxmlXml(graph)).nodes.U3.frictionFactor,undefined);}
 const conflicting=fromUxmlXml(text);const attrs=conflicting.components.find(x=>x.id==='SUP_N3').rawAttributes;attrs['PIPETOOLS-SUPPORT-CLEARANCES']=attrs['PIPETOOLS-SUPPORT-CLEARANCES'].replace('0.25','0.5');const {s}=await setup(toUxmlXml(conflicting));assert.ok(authoredMechanicsHolds(s).some(x=>x.includes('declared friction')));assert.equal(s.importPreview,true);
});
