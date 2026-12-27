import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {useSketchStore} from '../src/sketcher/SketcherStore.js';import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';import {lastBackgroundRun,lastCodeStressRun} from '../src/3d-analysis/store/runAnalysis.js';import {pushSketchToCalc} from '../src/sketcher/adapters/pushSketchToCalc.js';import {reviewBenchmarkVectors} from '../src/sketcher/review/benchmarkComparison.js';import {compareBenchmarkVectors} from '../src/sketcher/review/source/isoBenchmarkComparison.js';
const c=JSON.parse(fs.readFileSync('tests/fixtures/sk20/independent-control.json','utf8'));
test('ISO09 actual Calc case signed root reaction compared to frozen independent control by XYZ, sign inversion and stale refuse',async()=>{
 const p={type:'PIPE',od_mm:c.od_mm,wall_mm:c.wall_mm,material:'A106-B',materialDensity_kg_m3:c.steel_density,fluidDensity_kg_m3:c.fluid_density,insulationThickness_mm:c.insulation_mm,insulationDensity_kg_m3:c.insulation_density,operating:{designTemperature_C:21,designPressure_barg:0}};
 const doc={version:1,projectFrame:{upAxis:'Z',lengthUnit:'mm'},nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[c.L_m*1000,0,0],type:'free'}},segments:[{id:'P',startNode:'A',endNode:'B',properties:p}],sourceModel:null};
 assert.ok(useSketchStore.getState().applyNativeDocument(doc));useAnalysisStore.setState({calcMethod:'CODE_PCD',supportLoadMethod:'LOAD_CASES_PCD'});assert.ok(pushSketchToCalc());await lastBackgroundRun();await lastCodeStressRun();
 const s=useSketchStore.getState(),calc=useAnalysisStore.getState(),ref={source:'Frozen SK20 independent analytical mass benchmark',caseId:'SUS',metric:'force',unit:'N',frame:'GLOBAL_XYZ',upAxis:'Z',convention:'reaction',rows:[{id:'root',pointMm:[0,0,0],value:[0,0,c.reaction_z_N]}]};
 const r=reviewBenchmarkVectors(s,calc,'SUS',ref,.001,.0001,.0001);assert.equal(r.status,'NUMERIC_MATCH',r.reason);assert.equal(r.comparison.coverage.matched,1);assert.equal(r.engineeringQualified,false);
 const mo={...ref,metric:'moment',unit:'N m',rows:[{id:'root',pointMm:[0,0,0],value:[0,c.reaction_y_Nm,0]}]};assert.equal(reviewBenchmarkVectors(s,calc,'SUS',mo,.001,.0001,.0001).status,'NUMERIC_MATCH');
 const sign={...ref,convention:'action'};assert.equal(reviewBenchmarkVectors(s,calc,'SUS',sign,.001,.0001,.0001).status,'NUMERIC_DIFFERENCE');assert.equal(reviewBenchmarkVectors(s,calc,'SUS',{...ref,unit:'kN'},.001,.0001,.0001).status,'NOT_ASSESSED');assert.equal(reviewBenchmarkVectors(s,{...calc,inputReceipt:{...calc.inputReceipt,status:'stale'}},'SUS',ref,.001,.0001,.0001).status,'NOT_ASSESSED');
});
test('ISO09 source numerical comparator preserves ambiguity and zero-reference absolute tolerance',()=>{
 const r=(id,value,pointMm=[0,0,0])=>({id,value,pointMm});
 assert.equal(compareBenchmarkVectors([r('a',[1]),r('b',[1],[.005,0,0])],[r('c',[1])]).issues[0].type,'AMBIGUOUS_MATCH');
 assert.equal(compareBenchmarkVectors([r('a',[.0001])],[r('c',[0])],{criticalReferenceIds:['c'],absoluteTolerance:0}).passed,false);
 assert.equal(compareBenchmarkVectors([r('a',[.0001])],[r('c',[0])],{criticalReferenceIds:['c'],absoluteTolerance:.001}).passed,true);
});
