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
