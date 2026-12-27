import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {fromUxmlXml,toUxmlXml} from '../src/core/pcd/pcdApi.js';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';import {lastBackgroundRun,lastCodeStressRun} from '../src/3d-analysis/store/runAnalysis.js';
import {effectiveProcess} from '../src/sketcher/commands/engineeringTable.js';
import {normalizeLoadCases,applyLoadCaseEdit} from '../src/3d-analysis/model/loadCases.js';
const raw=fs.readFileSync('tests/fixtures/uxml/source-contact-reference/pts-exact-two-member-process.uxml','utf8');
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-8*Math.max(1,Math.abs(b)),a+' != '+b);
async function run(text=raw,opts={}){const p=prepareSourceImport('uxml',text);assert.ok(useSketchStore.getState().applySourceImport(p));assert.ok(pushSketchToCalc());await lastBackgroundRun();await lastCodeStressRun();useAnalysisStore.getState().setLoadCases({useMemberProcess:true,usePtsSourceGradeCurves:false,install:{value:20,unit:'C'},poisson:.3,...opts});await lastBackgroundRun();await lastCodeStressRun();return {p,s:useAnalysisStore.getState()};}
test('actual source-writer two T/P states: opt-in exact PTS screening table matches native, source and independent annulus',async()=>{
 let {p,s}=await run();assert.deepEqual(p.segments.map(x=>{const v=x.properties.sourceProcess;return [v.temperatureInstall_C,v.temperature_C,v.pressure_MPa,v.externalPressure_MPa,v.pressureAxialBasis,v.sourceMaterial];}),[[20,100,.5,0,'CLOSED_END_EXTENSION','A106-B'],[20,200,1.5,0,'CLOSED_END_EXTENSION','A106-B']]);
 const before=s.supportLoads.loadCases.cases.find(c=>c.id==='OPE');near(before.nodeDisplacements.U3.dx_mm,3.1408850510432433);assert.equal(s.loadCases.usePtsSourceGradeCurves,undefined);
 useAnalysisStore.getState().setLoadCases({usePtsSourceGradeCurves:true});await lastBackgroundRun();await lastCodeStressRun();s=useAnalysisStore.getState();
 const result=s.supportLoads.loadCases,c=result.cases.find(x=>x.id==='OPE'),rows=result.memberProcess.caseInputs.OPE;
 assert.equal(result.status,'CALCULATED');assert.equal(s.archivedSourceSketch.document.sourceModel.rawText,raw);assert.equal(rows.length,2);
 const a=51.13,b=57.15,psi=.006894757293168,nu=.3,install=-.14+(68-50)*.14/20;
 const refs=[[.5,28.8+(212-200)*(28.3-28.8)/100,.99+(212-200)*(1.21-.99)/25,.9287145789790875],[1.5,28.3+(392-300)*(27.7-28.3)/100,2.48+(392-375)*(2.70-2.48)/25,3.14429245845065]];
 let cumulative=0;
 for(let i=0;i<2;i++){const [P,E,thermal,sourceX]=refs[i],strain=(thermal-install)/1200,pressureStrain=(1-2*nu)*P*a*a/(b*b-a*a)/(E*1e6*psi);cumulative+=1000*(strain+pressureStrain);
  near(rows[i].thermalStrain,strain);near(rows[i].pressure_MPa,P);assert.equal(rows[i].externalPressure_MPa,0);assert.equal(rows[i].pressureAxialBasis,'CLOSED_END_EXTENSION');assert.match(rows[i].materialSource,/edition not qualified/);near(c.nodeDisplacements['U'+(i+2)].dx_mm,cumulative);near(c.nodeDisplacements['U'+(i+2)].dx_mm,sourceX);}
 near(c.nodeDisplacements.U3.dz_mm,-.8003375761622735);near(result.solverKnownGravityWeight_N??result.memberProcess.solverKnownGravityWeight_N,476.37734063680375);
 assert.equal(normalizeLoadCases(s.loadCases).usePtsSourceGradeCurves,true);assert.equal(applyLoadCaseEdit(s.params,s.loadCases,{useMemberProcess:false}).loadCases.usePtsSourceGradeCurves,undefined);
});
test('source process does not silently replace declared positive external pressure or unsupported axial basis; grade option requires source install',async()=>{
 for(const [k,v] of [['EXTERNAL-PRESSURE',100],['EXTERNAL-PRESSURE','unknown'],['PRESSURE-AXIAL-BASIS','OPEN_END']]){
  const g=fromUxmlXml(raw),a=g.components.find(x=>x.id==='S1').rawAttributes;a[k]=v;const {p,s}=await run(toUxmlXml(g));assert.match(effectiveProcess(p.segments[0],{useMemberProcess:true}).basis,/HOLD/);assert.match(s.supportLoads.loadCases.message,/Unsupported imported process basis/);assert.notEqual(s.supportLoads.loadCases.status,'CALCULATED');}
 const {s}=await run(raw,{usePtsSourceGradeCurves:true,install:{value:25,unit:'C'}});assert.match(s.supportLoads.loadCases.message,/matching installation temperature/);assert.notEqual(s.supportLoads.loadCases.status,'CALCULATED');
 const g=fromUxmlXml(raw);g.components.find(x=>x.id==='S1').rawAttributes['INSTALLATION-TEMPERATURE']='unknown';const invalid=await run(toUxmlXml(g),{usePtsSourceGradeCurves:true});assert.match(invalid.s.supportLoads.loadCases.message,/matching installation temperature/);
});
