import assert from 'node:assert/strict';
import test from 'node:test';
import {recoverBm3SustainedSection,bm3SustainedBendBasis} from '../src/3d-analysis/solvers/bm3SustainedReview.js';

const t=Math.PI/24;
const r=[Math.cos(t),Math.sin(t),0], s=[-Math.sin(t),Math.cos(t),0];
const force=[9864,500,83], moment=[4171753,2135500,433200];
const rotate=(v,axes)=>axes.map(a=>a.reduce((sum,x,j)=>sum+x*v[j],0));
const evaluate=(angleAxes,end='END',extra={})=>{
 const signed=[...rotate(force,angleAxes),...rotate(moment,angleAxes)].map(v=>end==='END'?v:-v);
 const localEndForces=end==='END'?[0,0,0,0,0,0,...signed]:[...signed,0,0,0,0,0,0];
 return recoverBm3SustainedSection({pipe:{od_mm:273.05,wall_mm:9.271},corrosion:1.6002,pressure:1,pressureBasis:'MEMBRANE_ONLY',
  indices:[1.906486,1.588738,1,1],tangent:[1,0,0],plane:[0,0,1],
  element:{localAxes:angleAxes,localEndForces},end,...extra});
};
const global=[[1,0,0],[0,1,0],[0,0,1]], skewed=[r,s,[0,0,1]];
test('Sustained stress is invariant to chord basis or the sign of the opposite end action',()=>{
 const a=evaluate(global),b=evaluate(skewed,'START');
 assert.ok(Math.abs(a.stressMPa-b.stressMPa)<1e-10);
 assert.ok(Math.abs(b.axialN-force[0])<1e-8);
 assert.ok(Math.abs(b.outOfPlaneNmm-moment[1])<1e-8);
 const bore=273.05-2*(9.271-1.6002), aRef=Math.PI/4*(273.05**2-bore**2), zRef=Math.PI/32*(273.05**4-bore**4)/273.05;
 const expected=Math.hypot((Math.PI*bore**2/4+force[0])/aRef+Math.hypot(1.906486*moment[2],1.588738*moment[1])/zRef,moment[0]/zRef);
 assert.ok(Math.abs(b.stressMPa-expected)<1e-10);
 assert.ok(Math.abs(b.stressMPa-evaluate(skewed,'START',{tangent:r}).stressMPa)>1);
 assert.ok(Math.abs(b.stressMPa-evaluate(skewed,'START',{corrosion:0}).stressMPa)>1);
});
test('Unsupported conditions remain explicitly unscored, not defaulted',()=>{
 for(const patch of [{corrosion:null},{corrosion:10},{pressure:null},{pressureBasis:'ALREADY_IN_FRAME'},
   {indices:null},{tangent:[0,0,1]},{end:null},{surface:true}]){
  const res=evaluate(skewed,'START',patch);
  assert.equal(typeof res.reason,'string');
  assert.equal(res.stressMPa,undefined);
 }
});

test('Unflanged B31J uses its P1 factors, not the Appendix D multiplier or chord estimates',()=>{
 const edition='B31_3_2022_B31J_2017', f={category:'Sustained',pressureMPa:.2,slot:1,multiplier:1,inPlane:1.954069,outOfPlane:1.628391,torsional:1};
 const b={caseSif:f,flangedEnds:{count:0},hasSourceInletStation:false,sifInPlane:9,sifOutOfPlane:9};
 assert.deepEqual(bm3SustainedBendBasis(edition,b,.2).indices,[1.954069,1.628391,1,1]);
 for(const patch of [{flangedEnds:null},{flangedEnds:{count:1}},{hasSourceInletStation:null},{caseSif:{...f,torsional:null}},{caseSif:{...f,category:'Operating'}},{caseSif:{...f,multiplier:.75}}])
  assert.equal(bm3SustainedBendBasis(edition,{...b,...patch},.2),null);
 assert.equal(bm3SustainedBendBasis(edition,b,2),null);
});
