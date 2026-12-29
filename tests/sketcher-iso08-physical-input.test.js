import test from 'node:test';import assert from 'node:assert/strict';import {reviewWaterState,reviewStraightPressure} from '../src/sketcher/diagnostics/physicalInputScreen.js';
const near=(a,b,tol=1e-8)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),a+' != '+b);
test('ISO08 source IF97 actual four independent IAPWS R7-97 table checks, bounded phase refusal',()=>{
 // Official release Table 5 (liquid), Table 15 first state (vapor).
 for(const [K,P,v] of [[300,3,.00100215168],[300,80,.000971180894],[500,3,.001202418],[300,.0035,39.4913866]]){
  const r=reviewWaterState({pureWater:true,temperatureC:K-273.15,absoluteMPa:P,source:'IAPWS R7-97 table verification'});assert.equal(r.status,'CALCULATED_DIAGNOSTIC',r.message);near(r.calculation.densityKgM3,1/v,1e-8);assert.equal(r.engineeringQualified,false);
 }
 for(const [C,P] of [[100,.101325],[426.85,.0035],[100,-1]])assert.equal(reviewWaterState({pureWater:true,temperatureC:C,absoluteMPa:P,source:'control'}).status,'HOLD');
 assert.equal(reviewWaterState({pureWater:false,temperatureC:200,absoluteMPa:3,source:'fluid'}).status,'HOLD');
});
const m={id:'P',properties:{type:'PIPE',od_mm:114.3,wall_mm:6.02}},inputs={pressureMPa:2,allowableMPa:100,qualityFactor:1,weldStrengthFactor:1,coefficientY:.4,corrosionMm:1,millTolerancePct:12.5,zeroExternal:true,source:'Independent supplied factor test',edition:'Synthetic equation control'};
test('ISO08 exact pinned source pressure equation, independent nominal/effective and capacity, no code approval',()=>{
 const r=reviewStraightPressure(m,inputs);assert.equal(r.status,'WITHIN_SUPPLIED_EQUATION');assert.equal(r.engineeringQualified,false);
 const t=2*114.3/(2*(100+2*.4)),effective=6.02*.875-1;
 near(r.calculation.pressureThicknessMm,t);near(r.calculation.requiredNominalMm,(t+1)/.875);near(r.calculation.effectiveWallMm,effective);near(r.calculation.pressureCapacityMPa,2*100*effective/(114.3-.8*effective));
 assert.equal(reviewStraightPressure({...m,properties:{...m.properties,wall_mm:1.2}},inputs).status,'BELOW_SUPPLIED_EQUATION');
 for(const x of [{...inputs,allowableMPa:''},{...inputs,pressureMPa:50},{...inputs,zeroExternal:false},{...inputs,edition:''}])assert.equal(reviewStraightPressure(m,x).status,'HOLD');
 assert.equal(reviewStraightPressure({...m,properties:{...m.properties,type:'ELBOW'}},inputs).status,'HOLD');
});
import {previewWaterAssignment,commitWaterAssignment,reviewedWaterEvidence,calcWaterDensityHold} from '../src/sketcher/diagnostics/reviewedWaterAssignment.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
import {useAnalysisStore} from '../src/3d-analysis/AnalysisStore.js';
import {withRunsPaused} from '../src/3d-analysis/store/runAnalysis.js';
import {build3DSimplifiedModelContract} from '../src/3d-analysis/model/3dSimplifiedModelContract.js';
import {segmentMass} from '../src/3d-analysis/solvers/segmentMass.js';
test('explicit pure water fixed density matches exact member T/P and native Calc mass; changes stale',()=>{
 const state={interactionMode:'edit',selectedSegmentId:'P',modelRevision:1,interactionEpoch:1,history:{past:[],future:[]},nodes:{A:{pos:[0,0,0],type:'anchor'},B:{pos:[1000,0,0],type:'free'}},segments:[{...m,startNode:'A',endNode:'B',properties:{...m.properties,material:'A106-B',materialDensity_kg_m3:7850,operating:{designTemperature_C:26.85,designPressure_barg:29},contents:{fluidDensity_kg_m3:1000},insulationThickness_mm:0}}]};
 const inp={pureWater:true,temperatureC:26.85,absoluteMPa:3,source:'IAPWS table control'},p=previewWaterAssignment(state,'P',inp,.1,true);assert.ok(p);near(p.after,1/.00100215168);assert.equal(previewWaterAssignment(state,'P',inp,.2,true),null);assert.equal(previewWaterAssignment(state,'P',inp,.1,false),null);assert.equal(commitWaterAssignment({...state,modelRevision:2},p),null);
 const tx=commitWaterAssignment(state,p),live={...state,...tx},e=reviewedWaterEvidence(tx.segments[0].properties);assert.ok(e.valid);assert.equal(tx.history.past.length,1);
 const h=buildSketchAnalysisInput(live);withRunsPaused(()=>useAnalysisStore.getState().importFromSketcher(h.nodes,h.segments,{...h.settings,deferRun:true}));const calc=useAnalysisStore.getState(),seg=calc.segments.find(s=>s.id==='P');assert.equal(calcWaterDensityHold(seg),null);
 const mass=segmentMass(build3DSimplifiedModelContract(calc).segments.find(s=>s.id==='P'));near(mass.masses.fluidMass_kg,Math.PI*(114.3-2*6.02)**2/4*1000*1e-9*p.after);
 assert.ok(calcWaterDensityHold({...seg,designTemperature_C:27}));const bad=structuredClone(live);bad.segments[0].properties.operating.designTemperature_C=27;assert.equal(buildSketchAnalysisInput(bad).settings.deferRun,true);
});
