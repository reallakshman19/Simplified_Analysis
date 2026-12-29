import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';import {fromUxmlXml,toUxmlXml} from '../src/core/pcd/pcdApi.js';import {useSketchStore} from '../src/sketcher/SketcherStore.js';import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';import {lastBackgroundRun,lastCodeStressRun} from '../src/3d-analysis/store/runAnalysis.js';import {build3DSimplifiedModelContract} from '../src/3d-analysis/model/3dSimplifiedModelContract.js';import {captureAnalysisInput} from '../src/3d-analysis/store/analysisInputSnapshot.js';import {solvePcdLoadCases} from '../src/3d-analysis/solvers/pcdLoadCases.js';import {codeResults} from '../src/3d-analysis/solvers/pcdCodeStress.js';
import {create3DSimplifiedReport,create3DSimplifiedReportMarkdown} from '../src/3d-analysis/reporting/create3DSimplifiedReport.js';
import {effectiveProcess} from '../src/sketcher/commands/engineeringTable.js';
const root='tests/fixtures/uxml/source-contact-reference/',raw=k=>fs.readFileSync(root+'pts-exact-tee-'+k+'.uxml','utf8'),oracle=k=>JSON.parse(fs.readFileSync(root+'pts-exact-tee-'+k+'-source-oracle.json','utf8'));
const near=(a,b,tol=1e-7)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),a+' != '+b);
async function setup(text){const p=prepareSourceImport('uxml',text);assert.ok(useSketchStore.getState().applySourceImport(p));assert.ok(pushSketchToCalc());await lastBackgroundRun();await lastCodeStressRun();useAnalysisStore.getState().setLoadCases({useMemberProcess:true,usePtsSourceGradeCurves:false,install:{value:20,unit:'C'},poisson:.3,elbows:'ARCS'});await lastBackgroundRun();await lastCodeStressRun();const s=useAnalysisStore.getState();return {p,s,r:s.supportLoads.loadCases};}
test('actual original PTS equal/reducing catalogue tee body allocated once across exact source ports; nominal source solver and native forces and all nodes agree',async()=>{
 for(const k of ['equal','reducing']){
  const text=raw(k),ref=oracle(k);assert.equal(createHash('sha256').update(text).digest('hex'),ref.sourceSha256);const {p,s,r}=await setup(text);assert.equal(r.status,'CALCULATED',r.message);assert.equal(s.archivedSourceSketch.document.sourceModel.rawText,text);
  const assembly=r.memberProcess.sourceTeeAssemblies[0],a=assembly.arms;assert.equal(assembly.totalDryMass_kg,12);assert.equal(a.length,3);assert.deepEqual(a.map(x=>x.role),['EP1','EP2','BP']);near(a.reduce((v,x)=>v+x.dryMass_kg,0),12);assert.equal(a[2].od_mm,k==='equal'?114.3:60.3);assert.equal(a[2].wall_mm,k==='equal'?6.02:3.91);assert.equal(p.segments.at(-1).properties.sourceProcess.fluidDensity_kg_m3,800);assert.equal(p.segments.at(-1).properties.bore,k==='equal'?100:50);assert.equal(p.segments.at(-1).properties.lineId,'BRANCH-A');
  const D=114.3,t=6.02,B=k==='equal'?D:60.3,T=k==='equal'?t:3.91,g=9.80665,area=(D,t)=>Math.PI/4*(D-2*t)**2,pipe=(D,t,L,rho)=>L*1e-9*(7850*(Math.PI/4*D**2-area(D,t))+rho*area(D,t)),m=pipe(D,t,900,1000),b=pipe(B,T,850,800),mr=12*100/350+area(D,t)*100*1000e-9,mb=12*150/350+area(B,T)*150*800e-9,W=(2*m+b+2*mr+mb)*g;
  near(ref.massKg,2*m+b+2*mr+mb);near(r.memberProcess.solverKnownGravityWeight_N,W);near(a[0].totalMass_kg,mr);near(a[2].totalMass_kg,mb);
  const c=r.cases.find(x=>x.id==='SUS'),anchor=c.rows.find(x=>x.nodeId==='U1');near(anchor.F_N.Z,W);assert.equal(s.supportLoads.summary.physicalGravityBasis,'CHECKED_PHYSICAL_SOURCE_MEMBER_MASSES');near(s.supportLoads.summary.imbalance_N,0,1e-3);assert.ok(!s.supportLoads.diagnostics.some(d=>d.code==='SUPPORT_LOAD_REACTION_IMBALANCE'));near(anchor.M_Nm.Y,-W);near(anchor.M_Nm.X,(b*575+mb*75)*g/1000);
  const ar=ref.nodes.find(x=>x.pointMm[0]===-1000);near(anchor.F_N.Z,ar.reaction[2]);near(anchor.M_Nm.X,ar.reaction[3]/1000);near(anchor.M_Nm.Y,ar.reaction[4]/1000);
  for(const [id,n] of Object.entries(s.nodes)){const refNode=ref.nodes.find(x=>x.pointMm.every((v,i)=>Math.abs(v-n.pos[i])<1e-6));assert.ok(refNode,id);const u=c.nodeDisplacements[id];['dx_mm','dy_mm','dz_mm','rx_rad','ry_rad','rz_rad'].forEach((key,i)=>near(u[key],refNode.displacement[i]));}
  assert.equal(r.code[0].excludedComponents.length,3);assert.deepEqual(r.code[0].excludedComponents.sort(),a.map(x=>x.memberId).sort());assert.ok(!r.code[0].rows.some(x=>a.some(t=>t.memberId===x.segmentId)));assert.equal(r.code[0].coverage,'PARTIAL_COMPONENT_EXCLUSIONS');assert.equal(r.code[0].maxRatio,null);assert.ok(!r.code.some(x=>x.id==='OCC'));
  const report=create3DSimplifiedReport({supportLoads:s.supportLoads,codeStress:s.codeStress,model:build3DSimplifiedModelContract(captureAnalysisInput(s,null,s.analysisRevision).input)});assert.equal(report.sourceComponentMassReceipts.tees[0].totalDryMass_kg,12);assert.deepEqual(report.codeStressTable[0].excludedComponents.sort(),a.map(x=>x.memberId).sort());assert.match(create3DSimplifiedReportMarkdown(report),/PARTIAL — overall ratio withheld/);
 }
});
test('source tee refuses missing/duplicated owner mass, missing or changed port geometry/process and live tampering',async()=>{
 const text=raw('reducing');
 for(const [edit,match] of [
  [(c)=>delete c.rawAttributes['PIPETOOLS-COMPONENT-MASS-KG'],/dry owner total/],
  [(c)=>c.derived.dimensions.weightKg=13,/dry owner total/],
  [(c)=>delete c.derived.pipeToolsTeePortProperties.BP,/port process records/],
  [(c)=>c.rawAttributes['FLUID-DENSITY-KG-M3']=500,/owner header contradicts/],
  [(c)=>c.derived.pipeToolsTeePortProperties.BP.rawAttributes['PIPETOOLS-COMPONENT-MASS-KG']=12,/dry ownership/],
  [(c)=>c.derived.pipeToolsTeePortProperties.BP.rawAttributes['PRESSURE-1']=700,/isothermal port process/],
  [(c)=>c.derived.engineeringGeometry.branchOdMm=80,/port section|invalid|arm/]
 ]){const g=fromUxmlXml(text),c=g.components.find(x=>x.type==='TEE');edit(c);const {p,r}=await setup(toUxmlXml(g));assert.notEqual(r.status,'CALCULATED',String(r.message));assert.match(r.message,match);assert.match(effectiveProcess(p.segments.at(-1),{useMemberProcess:true}).basis,/HOLD/);}
 const {s}=await setup(text),model=build3DSimplifiedModelContract(captureAnalysisInput(s,null,s.analysisRevision).input);const tee=model.segments.find(x=>x.sourceProcess?.ptsTee?.role==='BP');tee.contents.fluidDensity_kg_m3=900;const r=solvePcdLoadCases(model,{useMemberProcess:true,params:{installTemp_F:68}});assert.match(r.message,/differs from original/);assert.notEqual(r.status,'CALCULATED');
});

test('excluded fitting cannot publish an overall code ratio although remaining assessed pipe has finite ratio; absent OCC remains absent',()=>{
 const frame={results:{contactConverged:true}},members={P:{codeStress:{stressMPa:40,allowableMPa:100,ratio:.4,positionMm:0,edition:'fixture',warnings:[]}},T:{codeStress:{stressMPa:20,allowableMPa:100,ratio:.2,positionMm:0,edition:'fixture',warnings:[]}}};
 const r=codeResults({results:{cases:{SUS:{frame,members}}}},{pieceOf:{P:{segmentId:'P',zone:'straight',offset_mm:0},T:{segmentId:'T',zone:'straight',offset_mm:0,stiffnessOnly:true}}});assert.equal(r.length,1);assert.equal(r[0].coverage,'PARTIAL_COMPONENT_EXCLUSIONS');assert.equal(r[0].maxRatio,null);assert.equal(r[0].assessedMaxRatio,.4);assert.deepEqual(r[0].excludedComponents,['T']);
});
