import test from 'node:test';import assert from 'node:assert/strict';import {Worker} from 'node:worker_threads';import fs from 'node:fs';import {runIndustrialRackReference} from '../src/3d-analysis/run/ptsIndustrialRackHost.js';import {rackReferenceRequest} from '../src/3d-analysis/run/ptsIndustrialRackReference.js';import {localSolidInputHash} from '../src/3d-analysis/run/ptsNativeLocalSolidReview.js';
const oracle=JSON.parse(fs.readFileSync('src/3d-analysis/run/fixtures/ptsRackReferenceOracle.json','utf8')),worker=()=>{const w=new Worker(new URL('./fixtures/pts-iso3d/workerHarness.mjs',import.meta.url),{type:'module'}),p={postMessage:x=>w.postMessage(x),terminate:()=>w.terminate()};w.on('message',data=>p.onmessage?.({data}));w.on('error',e=>p.onerror?.(e));return p;};
test('exact N48/N96 original source compiler request hashes and actual migrated worker, independent native and explicit stage replay',async()=>{
 const results={};
 for(const count of [48,96])for(const start of ['warm','cold']){
  const key=count+'-'+start;assert.equal(await localSolidInputHash(rackReferenceRequest(count,start)),oracle.results[key].inputSha256);
  const r=await runIndustrialRackReference({count,start,workerFactory:worker});assert.equal(r.status,'MIGRATED_SOURCE_REFERENCE_VERIFIED',r.message);assert.equal(r.engineeringQualified,false);const x=r.result;assert.equal(x.source.last,'OPE');assert.ok(x.comparisons>=200);assert.equal(x.source.contacts.length,count/6);assert.equal(x.source.warm>0,start==='warm');
  for(const [native,comparison] of [[x.native,x.nativeComparison],[x.replay,x.replayComparison]]){if(comparison.status==='HOLD_INCOMPLETE_NATIVE_HISTORY'){assert.equal(native.terminal,null);assert.equal(native.dissipation,null);assert.equal(native.failure.id,'OPE');assert.ok(Number.isFinite(native.failure.residual.slipDirectionN));}else assert.ok(['MATCH_REFERENCE','DIFFERENT_REFERENCE'].includes(comparison.status));}
  console.log(key,x.comparisons,x.source.solves,x.source.dissipation,x.native.status,x.native.last,x.nativeComparison.status,x.replay.status,x.replay.last,x.replayComparison.status,x.native.failure,x.replay.failure);
  results[key]=x;
 }
 assert.equal(results['48-warm'].nativeComparison.status,'HOLD_INCOMPLETE_NATIVE_HISTORY');assert.equal(results['48-warm'].replayComparison.status,'HOLD_INCOMPLETE_NATIVE_HISTORY');
 for(const count of [48,96]){const a=results[count+'-warm'].source,b=results[count+'-cold'].source;assert.ok(a.terminal.every((v,i)=>Math.abs(v-b.terminal[i])<1e-6));assert.ok(Math.abs(a.dissipation/b.dissipation-1)<1e-6);}
});
test('rack host refuses out-of-scope size/start, forged worker and cancellation',async()=>{
 assert.equal((await runIndustrialRackReference({count:49,start:'warm'})).status,'NOT_QUALIFIED');assert.equal((await runIndustrialRackReference({count:48,start:'other'})).status,'NOT_QUALIFIED');
 assert.equal((await runIndustrialRackReference({count:48,start:'warm',run:async()=>({inputSha256:'forged'})})).status,'NOT_QUALIFIED');
 const c=new AbortController();c.abort();assert.equal((await runIndustrialRackReference({count:48,start:'warm',signal:c.signal,workerFactory:worker})).status,'CANCELLED');
});
