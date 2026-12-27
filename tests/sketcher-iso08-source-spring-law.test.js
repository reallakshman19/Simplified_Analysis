import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {fromUxmlXml,toUxmlXml} from '../src/core/pcd/pcdApi.js';
import {uxmlToCanonical} from '../src/core/geometry/adapters/uxmlToCanonical.js';
import {sourceMechanicsHold} from '../src/sketcher/commands/sourceMechanicsHold.js';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';
import {lastBackgroundRun,lastCodeStressRun} from '../src/3d-analysis/store/runAnalysis.js';
import {authoredMechanicsHolds} from '../src/3d-analysis/store/authoredMechanicsHold.js';
const raw=fs.readFileSync(new URL('./fixtures/uxml/source-contact-reference/pts-exact-tip-spring.uxml',import.meta.url),'utf8');
const oracle=JSON.parse(fs.readFileSync(new URL('./fixtures/uxml/source-contact-reference/pts-exact-tip-spring-source-oracle.json',import.meta.url),'utf8'));
const near=(a,b,t=1e-7)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=t*Math.max(1,Math.abs(b)),a+' != '+b);
const hold=(p,axis='Z')=>sourceMechanicsHold(p.nodes.U3,p.nodes.U3.meta.uxmlSupportRecords,{nodeId:'U3',nodes:p.nodes,segments:p.segments,verticalAxis:axis});
test('exact original PTS generated spring imports rate and zero installed preload, matching signed original and independent beam reactions',async()=>{
 const p=prepareSourceImport('uxml',raw);assert.equal(p.nodes.U3.spring_N_per_mm,2000);assert.equal(p.nodes.U3.spring_preload_N,0);assert.deepEqual(hold(p),[]);
 assert.equal(uxmlToCanonical(raw).supportExtras.U3.supportType,'spring');
 assert.ok(useSketchStore.getState().applySourceImport(p));assert.ok(pushSketchToCalc());await lastBackgroundRun();await lastCodeStressRun();
 useAnalysisStore.getState().setLoadCases({useMemberProcess:true,usePtsSourceGradeCurves:true,install:{value:20,unit:'C'},poisson:.3});await lastBackgroundRun();await lastCodeStressRun();
 const s=useAnalysisStore.getState();assert.deepEqual(authoredMechanicsHolds(s),[]);assert.equal(s.nodes.U3.spring_N_per_mm,2000);assert.equal(s.nodes.U3.spring_preload_N,0);
 const c=s.supportLoads.loadCases.cases.find(x=>x.id==='SUS'),tip=c.rows.find(x=>x.nodeId==='U3'),anchor=c.rows.find(x=>x.nodeId==='U1');
 assert.equal(c.status,'CALCULATED');
 const D=114.3,d=102.26,L=2000,E=oracle.modulusMPa,I=Math.PI/64*(D**4-d**4),A=Math.PI/4*(D**2-d**2),Ai=Math.PI/4*d**2,W=(7850*A+1000*Ai)*L*1e-9*9.80665;
 const R=2000*(W/L)*L**4/(8*E*I)/(1+2000*L**3/(3*E*I));
 near(tip.F_N.Z,R);near(tip.F_N.Z,oracle.nodeResults.N3.reaction[2]);near(anchor.F_N.Z,oracle.nodeResults.N1.reaction[2]);near(anchor.M_Nm.Y,oracle.nodeResults.N1.reaction[4]/1000);near(tip.move_mm.Z,oracle.nodeResults.N3.displacement[2]);near(tip.move_mm.Z,-R/2000);
 for(const [key,n] of Object.entries(oracle.nodeResults)){const native=c.nodeDisplacements['U'+key.slice(1)];for(const [i,dof] of ['dx_mm','dy_mm','dz_mm','rx_rad','ry_rad','rz_rad'].entries())near(native[dof],n.displacement[i]);}
 assert.equal(s.archivedSourceSketch.document.sourceModel.rawText,raw);
});
test('Y-up spring semantics remain scalar and matching rate/preload is bound, not editable without source mismatch',()=>{
 const p=prepareSourceImport('uxml',raw,{verticalAxis:'Y'});assert.equal(p.nodes.U3.spring_N_per_mm,2000);assert.equal(p.nodes.U3.spring_preload_N,0);assert.deepEqual(hold(p,'Y'),[]);
 const changed={...p,nodes:{...p.nodes,U3:{...p.nodes.U3,spring_preload_N:100}}};assert.ok(hold(changed,'Y').some(r=>r.includes('verified source law')));
 changed.nodes.U3={...p.nodes.U3,spring_N_per_mm:1000};assert.ok(hold(changed,'Y').some(r=>r.includes('verified source law')));
});
test('generic stiffness, missing host/source, invalid spring and incompatible extra fields stay unresolved',()=>{
 for(const edit of [
  (g,r)=>g.header.axes.source.format='OTHER',
  (g,r)=>r.hostCandidates=[],
  (g,r)=>r.restraint.stiffness=0,
  (g,r)=>r.restraint.stiffness=-2000,
  (g,r)=>r.restraint.direction='X',
  (g,r)=>r.restraint.gap=2,
  (g,r)=>r.restraint.coldLoadN=100,
  (g,r)=>g.anchors.find(a=>a.id==='SUP_N3:a1').meta.isoEditorNodeId='N4',
 ]){const g=fromUxmlXml(raw),r=g.supports.find(x=>x.componentId==='SUP_N3');edit(g,r);const p=prepareSourceImport('uxml',toUxmlXml(g));assert.equal(p.nodes.U3.spring_N_per_mm,undefined);assert.ok(hold(p).length);}
 const g=fromUxmlXml(raw),r=g.supports.find(x=>x.componentId==='SUP_N3');g.header.axes.source.format='OTHER';delete r.restraint.stiffness;r.restraint.springRateNPerMm=2000;r.restraint.coldLoadN=0;
 let p=prepareSourceImport('uxml',toUxmlXml(g));assert.equal(p.nodes.U3.spring_N_per_mm,2000);assert.deepEqual(hold(p),[]);
 delete r.restraint.coldLoadN;p=prepareSourceImport('uxml',toUxmlXml(g));assert.equal(p.nodes.U3.spring_N_per_mm,undefined);assert.ok(hold(p).length);
});
test('direct Calc import cannot turn an unresolved source spring into a rigid restraint',async()=>{
 const graph=fromUxmlXml(raw);graph.header.axes.source.format='OTHER';
 const unresolved=uxmlToCanonical(toUxmlXml(graph));
 assert.ok(useAnalysisStore.getState().importFromUxmlResult(unresolved));await lastBackgroundRun();await lastCodeStressRun();
 let state=useAnalysisStore.getState();assert.ok(authoredMechanicsHolds(state).some(x=>x.includes('declared spring')));assert.equal(state.importPreview,true);
 const exact=uxmlToCanonical(raw);assert.ok(useAnalysisStore.getState().importFromUxmlResult(exact));await lastBackgroundRun();await lastCodeStressRun();
 state=useAnalysisStore.getState();assert.equal(state.nodes.U3.supportType,'spring');assert.equal(state.nodes.U3.spring_N_per_mm,2000);assert.equal(state.nodes.U3.spring_preload_N,0);assert.deepEqual(authoredMechanicsHolds(state),[]);
});
