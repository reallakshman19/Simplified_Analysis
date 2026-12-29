import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {runPtsPhysicalArc,validatePtsPhysicalArc,PTS_PHYSICAL_ARC_TASK} from '../src/core/ptsIso3d/ptsIsoPhysicalArc.js';
import {arcRequest,independentMoment} from './fixtures/sm05/nativeArcReference.js';
const eq=(actual,expected,abs=1e-7,rel=1e-8)=>assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<=Math.max(abs,Math.abs(expected)*rel),actual+' != '+expected);
const eqv=(actual,expected,abs)=>expected.forEach((v,i)=>eq(actual[i],v,abs));
for(const p of [0,2,4])for(const basis of ['OPEN_END','CLOSED_END_EXTENSION'])for(const M of [-240000,240000])for(const sign of [-1,1]){
 test('SM05 signed native arc '+[p,basis,M,sign].join(' '),async()=>{
  const request=arcRequest({p,basis,M,sign}),ref=independentMoment(request),r=await runPtsPhysicalArc(request);
  assert.equal(r.status,'CALCULATED',JSON.stringify(r.diagnostics));assert.equal(r.engineeringQualified,false);
  assert.match(r.receipt.inputSha256,/^[0-9a-f]{64}$/);
  const a=r.physical;
  assert.equal(a.formulation,'NATIVE_CIRCULAR_FLEXIBILITY');eq(a.developedLengthMm,ref.length);
  eqv(a.tipDisplacement,ref.motion,1e-8);eqv(a.anchorReaction,ref.reaction,1e-5);
  eq(a.section.areaMm2,ref.area);eq(a.section.inertiaMm4,ref.I);eq(a.section.modulusMm3,ref.Z);
  eq(a.pressure.extensionStrain,ref.strain,1e-12);eq(a.pressure.combinedPeak.result.governing.vonMisesMPa,ref.vm);
  eq(a.nominalEquivalentStressMPa,ref.nominal);
  eq(a.mass.knownMassKg,ref.mass);eqv(a.mass.centerMm,ref.center,1e-6);
  eq(a.factors.flexibilityInPlane,ref.k);
  eq(a.extrema.quantities.bendingZNmm.min.value,M,1e-5);
  eq(a.extrema.quantities.bendingZNmm.max.value,M,1e-5);
  assert.equal(a.extrema.certifiedBound,false);assert.equal(a.pressure.combinedPeak.certifiedBound,false);
  eqv(a.curve.stations.at(-1).pointMm,[1000,sign*1000,0],1e-7);
 });
}
test('SM05 supported nonzero external pressure and explicit pressure correction separately',async()=>{
 for(const request of [arcRequest({p:4,external:1,basis:'CLOSED_END_EXTENSION'}),arcRequest({p:4,R:200,correction:'YES'})]){
  const ref=independentMoment(request),r=await runPtsPhysicalArc(request);
  assert.equal(r.status,'CALCULATED',JSON.stringify(r.diagnostics));eqv(r.physical.tipDisplacement,ref.motion,1e-8);eq(r.physical.pressure.extensionStrain,ref.strain,1e-12);eq(r.physical.factors.flexibilityInPlane,ref.k);eq(r.physical.pressure.combinedPeak.result.governing.vonMisesMPa,ref.vm);
 }
});
test('SM05 signed physical force field and station extrema, independent equilibrium',async()=>{
 // Fx = -600, Fy = +800 -> axial min at root -600, max at tip +800;
 // out-of-plane bending Mz = (R-x)*Fy - (R-y)*Fx, monotonic here.
 const req=arcRequest({p:0,M:0,F:[-600,800,0]}),r=await runPtsPhysicalArc(req);
 assert.equal(r.status,'CALCULATED',JSON.stringify(r.diagnostics));
 const a=r.physical;
 eqv(a.anchorReaction,[600,-800,0,0,0,-1400000],1e-5);
 const q=a.extrema.quantities;
 eq(q.axialN.min.value,-600);eq(q.axialN.max.value,800);eq(q.bendingZNmm.max.value,1400000,1e-4);eq(q.bendingZNmm.min.value,0,1e-4);
 for(const row of a.curve.stations){
  const theta=row.stationMm/1000,x=1000*Math.sin(theta),y=1000*(1-Math.cos(theta));
  eqv(row.pointMm,[x,y,0]);eqv(row.forceN,[-600,800,0]);eqv(row.momentNmm,[0,0,(1000-x)*800+(1000-y)*600],1e-4);
  eq(row.axialN,-600*Math.cos(theta)+800*Math.sin(theta));
 }
});
test('SM05 mass ledger includes fluid, insulation and signed gravity moment',async()=>{
 const req=arcRequest({p:0,M:0}),m=req.input.geometry.segments[0],s=req.input.settings;
 m.meta.fluidDensityKgM3=1000;m.meta.insulationMm=20;m.meta.insulationDensityKgM3=100;
 s.accelerationMmS2=[0,0,-9810];
 const r=await runPtsPhysicalArc(req),ref=independentMoment(req),a=r.physical,D=m.diameter,d=D-2*m.thickness,fluid=Math.PI*d*d/4*ref.length*1000*1e-9,ins=Math.PI*((D+40)**2-D**2)/4*ref.length*100*1e-9,total=ref.mass+fluid+ins,W=total*9.81;
 assert.equal(r.status,'CALCULATED',JSON.stringify(r.diagnostics));eq(a.mass.knownMassKg,total);eq(a.mass.fluidKg,fluid);eq(a.mass.insulationKg,ins);eqv(a.anchorReaction,[0,0,W,+ref.center[1]*W,-ref.center[0]*W,0],1e-4);
});
test('SM05 refuses unsupported or unreviewed inputs without a numeric payload',async()=>{
 const mutations=[
  r=>r.scope={kind:'CALC_WEIGHT_SNAPSHOT',id:'scope',fingerprint:'3DC-1234567890123456',revision:0,upAxis:'Y',sourceScope:'FULL_MODEL'},
  r=>r.input.geometry.diagnostics=[{severity:'HOLD'}],
  r=>r.input.geometry.nodes[0].rawProperties={unreviewed:true},
  r=>r.input.geometry.nodes[0].restraint='FREE',
  r=>r.input.geometry.segments[0].meta.arc.normal=[0,0,2],
  r=>r.input.geometry.segments[0].meta.arc.sweepRad=1,
  r=>r.input.geometry.segments[0].meta.arc.centerMm=[0,1001,0],
  r=>r.input.geometry.segments[0].meta.bendFactorMethod='UNKNOWN',
  r=>delete r.input.geometry.segments[0].meta.bendPressureCorrection,
  r=>r.input.geometry.segments[0].meta.explicitModulusOverride=false,
  r=>r.input.geometry.segments[0].thickness=0.01,
  r=>r.input.settings.arcFormulation='chord',
  r=>r.input.settings.pressure.axialBasis='MEMBRANE_ONLY',
  r=>r.input.settings.pressure.externalMPa=3,
  r=>delete r.input.settings.pressure,
  r=>r.input.settings.pressure.internalMPa=-1,
  r=>delete r.input.settings.nodeOverrides.B.loads.x,
  r=>r.input.settings.forceRun=true,
  r=>r.input.settings.contacts=[],
  r=>r.input.geometry.segments[0].meta.bendFactors={sifInPlane:1},
 ];
 for(const mutate of mutations){const req=arcRequest();mutate(req);assert.equal(validatePtsPhysicalArc(req).ok,false);const r=await runPtsPhysicalArc(req);assert.equal(r.status,'NOT_QUALIFIED');assert.equal(r.physical,null);assert.equal(r.receipt,null);}
});
test('SM05 actual application worker roundtrip equals inline AND retains refusal',async()=>{
 const worker=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url));
 try{
  const run=req=>new Promise((resolve,reject)=>{worker.once('message',resolve);worker.once('error',reject);worker.postMessage({id:5,task:PTS_PHYSICAL_ARC_TASK,input:req});});
  const req=arcRequest(),inline=await runPtsPhysicalArc(req),w=await run(req);
  assert.equal(w.id,5);assert.deepEqual(w.result,inline);
  req.input.settings.pressure.axialBasis='UNSPECIFIED';
  const bad=await run(req);assert.equal(bad.result.status,'NOT_QUALIFIED');assert.equal(bad.result.physical,null);
 }finally{await worker.terminate();}
});
