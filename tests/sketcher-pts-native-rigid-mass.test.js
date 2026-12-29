import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {Worker} from 'node:worker_threads';
import {runInWorker} from '../src/3d-analysis/run/runInWorker.js';
import {compileExplicitRigidMassSnapshot,runNativeRigidMassWorker} from '../src/3d-analysis/run/ptsNativeRigidMass.js';
import {runPcdSolver,PCD_UPSTREAM} from '../src/core/pcd/pcdApi.js';
const fixture=JSON.parse(fs.readFileSync('tests/fixtures/uxml/pts-rigid-mass-controls/oracle.json','utf8'));
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(b)),a+' != '+b);
const worker=()=>{const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'}),p={postMessage:x=>w.postMessage(x),terminate:()=>w.terminate()};w.on('message',data=>p.onmessage?.({data}));w.on('error',e=>p.onerror?.(e));return p;};
const results={
 'member-density':[1.6,2.0106192982974678], 'case-hyd':[2,2.0106192982974678], 'case-empty':[0,2.0106192982974678],
 'explicit-no-volume':[8,2.0106192982974678], 'stale-mass-case':[null,2.0106192982974678],'empty-with-stale-mass':[0,2.0106192982974678],
 'volume-unknown':[null,2.0106192982974678], 'density-unknown':[null,2.0106192982974678],'zero-volume-density-unknown':[0,2.0106192982974678],
 'envelope-unknown':[1.6,null],'zero-insulation':[1.6,0],'insulation-density-unknown':[1.6,null],'insulation-thickness-unknown':[1.6,null],
 'project-density':[1,2.0106192982974678], 'project-insulation':[1.6,1.9477874452256716], 'signed-acceleration':[1.6,2.0106192982974678]
};
test('16 actual original ISO Draw rigid-body controls through separate native PCD worker; source and analytic mass, signed origin wrench and COG',async()=>{
 let checks=0;
 for(const {id,request,expected:e} of fixture.controls){
  const r=await runInWorker('native-explicit-rigid-mass',request,{workerFactory:worker}),f=r.frame.results,m=f.massProperties,row=m.rows[0],b=r.basis[0];
  assert.deepEqual(r.engine,PCD_UPSTREAM);assert.equal(r.engineeringQualified,false);assert.equal(r.adapter,'SA_EXPLICIT_RIGID_BODY_MASS/v1');assert.equal(row.count,1);assert.equal(f.rigidResults.V.mass.generatedRigidArm,false);
  const [fluid,ins]=results[id],total=20+(fluid??0)+(ins??0),center=[400,50,0],force=request.settings.accelerationMmS2.map(x=>x*total/1000),moment=[center[1]*force[2],-center[0]*force[2],center[0]*force[1]-center[1]*force[0]];
  assert.equal(b.fluidBasis,e.fluidBasis);assert.equal(b.fluidKg===null,fluid===null);assert.equal(b.insulationKg===null,ins===null);
  assert.equal(row.unavailableFluid,e.fluidUnknown);assert.equal(row.unavailableInsulation,e.insUnknown);assert.deepEqual([...row.inputIssues].sort(),[...e.issues].sort());assert.equal(m.complete,!e.fluidUnknown&&!e.insUnknown);
  assert.equal(r.status,e.fluidUnknown||e.insUnknown?'PARTIAL_KNOWN_LOADS':'CALCULATED');
  for(const [actual,source,independent] of [[m.knownMassKg,e.totalKg,total],[row.knownDryKg,e.dryKg,20],[row.fluidKg,e.fluidKg,fluid??0],[row.insulationKg,e.insKg,ins??0],...row.centerMm.map((v,i)=>[v,e.center[i],center[i]]),...m.gravityForceN.map((v,i)=>[v,e.force[i],force[i]]),...m.gravityMomentOriginNmm.map((v,i)=>[v,e.moment[i],moment[i]]),...f.nodeResults.A.reaction.map((v,i)=>[v,e.reaction[i],-[...force,...moment][i]]),...f.nodeResults.B.displacement.map((v,i)=>[v,e.tip[i],0])]){near(actual,source);near(actual,independent);checks++;}
  near(m.deltaKg,0);assert.equal(f.contactConverged,true);
 }
 assert.equal(checks,400);
});
test('explicit rigid adapter fixes actual native omission without changing native default or source snapshot',async()=>{
 const req=fixture.controls[0].request,copy=structuredClone(req),ordinary=runPcdSolver('spatial-frame-3d',req);
 near(ordinary.results.totalMassKg,21.6);const scoped=await runNativeRigidMassWorker(req);
 near(scoped.frame.results.totalMassKg,23.61061929829747);assert.deepEqual(req,copy);
 const stale=fixture.controls.find(x=>x.id==='stale-mass-case').request;
 near(runPcdSolver('spatial-frame-3d',stale).results.totalMassKg,28);
 const corrected=await runNativeRigidMassWorker(stale);near(corrected.frame.results.totalMassKg,22.010619298297467);assert.equal(corrected.status,'PARTIAL_KNOWN_LOADS');
});
test('invalid physical fields, shared owner and generated arms are rejected rather than guessed',async()=>{
 const req=fixture.controls[0].request;
 for(const p of [{insulationOdMm:0},{fluidVolumeMm3:-1},{fluidDensityKgM3:NaN},{fluidMassKg:-5},{insulationMm:-1},{insulationDensityKgM3:-1},{generatedRigidArm:true},{computedArmMass:{}},{massOwnerSpec:{}}]){
  const bad=structuredClone(req);Object.assign(bad.geometry.segments[0].meta,p);assert.throws(()=>compileExplicitRigidMassSnapshot(bad.geometry,bad.settings));}
 const shared=structuredClone(req);shared.geometry.segments[0].meta.massOwnerId='V';shared.geometry.segments.push({...shared.geometry.segments[0],id:'W'});assert.throws(()=>compileExplicitRigidMassSnapshot(shared.geometry,shared.settings),/Shared physical/);
 await assert.rejects(runNativeRigidMassWorker({...req,settings:{...req.settings,modalAnalysis:true}}));
});
