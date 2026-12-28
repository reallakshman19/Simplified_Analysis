import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {Worker} from 'node:worker_threads';
import {COMPOUND_REFERENCE_CASES,COMPOUND_REFERENCE_SCHEMA,COMPOUND_REFERENCE_TASK,buildCompoundReference,runCompoundContactReference} from '../src/core/ptsIso3d/ptsCompoundContactReference.js';
import {runInWorker} from '../src/3d-analysis/run/runInWorker.js';
import {runCompoundContactReferenceHost} from '../src/3d-analysis/run/ptsCompoundContactReferenceHost.js';
const worker=()=>{const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'}),p={postMessage:x=>w.postMessage(x),terminate:()=>w.terminate()};w.on('message',data=>p.onmessage?.({data}));w.on('error',e=>p.onerror?.(e));return p;};
const request=caseId=>({schema:COMPOUND_REFERENCE_SCHEMA,caseId});
const frozenHashes=JSON.parse(readFileSync(new URL('./fixtures/pts-iso3d/compound-contact-reference-hashes.json',import.meta.url),'utf8'));
test('actual migrated worker: independent signed sloped REST/guide/axial stop and rigid-joint reference cases',async()=>{
 let comparisons=0,passed=0,held=0;
 for(const c of COMPOUND_REFERENCE_CASES){
  const a=await runCompoundContactReferenceHost({caseId:c.id,workerFactory:worker});
  assert.equal(a.engineeringQualified,false);if(c.id!=='LOCKED_COMPOUND')assert.equal(a.receipt?.inputSha256,frozenHashes[c.id]);
  if(c.id==='SLOPE_025_Z_REVERSE'){assert.equal(a.status,'NOT_QUALIFIED');assert.equal(a.solverDisposition?.converged,false);assert.equal(a.solverDisposition?.status,'PARTIAL');assert.equal(a.result,null);held++;continue;}
  if(c.id==='LOCKED_COMPOUND'){assert.equal(a.status,'NOT_QUALIFIED');assert.equal(a.result,null);const {splitA:x,splitB:y}=a.nonunique;assert.ok(x.resultant.every((v,i)=>Math.abs(v-y.resultant[i])<1e-10));assert.ok(Math.hypot(...x.friction)<=.3*x.rest&&Math.hypot(...y.friction)<=.3*y.rest);assert.notDeepEqual(x.friction,y.friction);held++;continue;}
  assert.equal(a.status,'REFERENCE_VERIFIED',c.id+' '+a.failures);assert.ok(a.receipt.inputSha256.match(/^[a-f0-9]{64}$/));assert.ok(a.result.comparisons.every(r=>r.difference!==null&&r.difference<=r.tolerance));assert.equal(a.result.frame.contactConverged,true);
  if(c.id.startsWith('RIGID'))assert.equal(Object.keys(a.result.frame.rigidResults).length,2);
  comparisons+=a.result.comparisons.length;passed++;
 }
 assert.equal(passed,9);assert.equal(held,2);assert.equal(comparisons,766);
});
test('reference does not widen ordinary Calc or accept source/model settings; cancel is real',async()=>{
 for(const req of [{...request('SLOPE_005_Z_SLIP'),geometry:{}},{...request('RIGID_JOINT_Z_SLIP'),scope:'CALC_SOURCE_CONTACT_SNAPSHOT'},request('unknown'),null]){
  const r=await runCompoundContactReference(req);assert.equal(r.status,'NOT_QUALIFIED');assert.equal(r.result,null);
 }
 const c=new AbortController();c.abort();await assert.rejects(()=>runInWorker(COMPOUND_REFERENCE_TASK,request('SLOPE_005_Z_SLIP'),{signal:c.signal,workerFactory:worker}),{name:'AbortError'});
 const bad=await runCompoundContactReferenceHost({caseId:'SLOPE_005_Z_SLIP',run:async()=>({status:'REFERENCE_VERIFIED',engineeringQualified:false,authority:'SOURCE_INDEPENDENT_FIXED_SYNTHETIC_REFERENCE',receipt:{inputSha256:'forged'},result:{}})});assert.equal(bad.status,'NOT_QUALIFIED');assert.equal(bad.result,null);
 const x=buildCompoundReference('LOCKED_COMPOUND');assert.equal(x.nonunique,true);assert.equal(x.input,undefined);
});
