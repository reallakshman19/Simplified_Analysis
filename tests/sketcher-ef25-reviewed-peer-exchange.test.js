import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {prepareCii14ReviewedExchange,exportUnchangedCii14ReviewedExchange} from '../src/sketcher/adapters/cii14ReviewedExchange.js';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {verifyCii14NativeReview} from '../src/core/geometry/adapters/cii14NativeReview.js';
import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';
const raw=fs.readFileSync(new URL('fixtures/uxml/cii14-reviewed-pts-roundtrip-control.uxml',import.meta.url),'utf8');
test('EF25 peer review-only UXML restores exact physical owners and untouched native source; byte-for-byte re-export',async()=>{
 const s=await prepareCii14ReviewedExchange(raw);assert.equal(s.summary.sourceFormat,'cii14-reviewed-uxml');assert.equal(Object.keys(s.nodes).length,4);assert.equal(s.segments.length,3);
 assert.equal(s.sourceModel.cii14GeometryReview.fittingReviews.length,1);assert.equal(s.sourceModel.cii14GeometryReview.rigidWeightReview.rows.length,1);
 const native=await verifyCii14NativeReview(s.sourceModel.rawText);assert.equal(native.status,'VERIFIED_ORIGINAL_BYTES');assert.equal(native.rigids.rows[0].weightN,123.4567);
 const r=exportUnchangedCii14ReviewedExchange(s);assert.equal(r,raw);const second=await prepareCii14ReviewedExchange(r);assert.deepEqual(second,s);const holds=buildSketchAnalysisInput(s).settings.sourceCriticalHolds;assert.ok(holds.length);assert.ok(!holds.some(x=>x.includes('source restraint station changed without a reviewed attachment')));assert.ok(holds.some(x=>x.includes('restraint not assigned')||x.includes('support restraints are not fully assigned')));
 assert.throws(()=>prepareSourceImport('uxml',raw),/verified source-import path/);
});
test('EF25 mixed geometry, release promotion, changed archive evidence and new unrepresented edits fail closed',async()=>{
 const s=await prepareCii14ReviewedExchange(raw),id=Object.keys(s.nodes)[0];
 const far=s.sourceModel.cii14GeometryReview.fittingReviews[0].relocatedSupport.nodeId;const drift={...s,nodes:{...s.nodes,[far]:{...s.nodes[far],pos:s.nodes[far].pos.map((v,i)=>v+(i===0?1:0))}}};assert.ok(buildSketchAnalysisInput(drift).settings.sourceCriticalHolds.some(x=>x.includes('source restraint station changed without a reviewed attachment')));assert.throws(()=>exportUnchangedCii14ReviewedExchange({...s,nodes:{...s.nodes,[id]:{...s.nodes[id],pos:[1,2,3]}}}),/changed/);
 await assert.rejects(prepareCii14ReviewedExchange(raw.replace('&quot;analysisRelease&quot;:&quot;BLOCKED&quot;','&quot;analysisRelease&quot;:&quot;READY&quot;')),/invalid or release-promoted/);
 const modified=raw.replace(/(&quot;exactRadiusMm&quot;:)100/,'$1101');assert.notEqual(modified,raw);await assert.rejects(prepareCii14ReviewedExchange(modified),/exact elbow-port receipts|Unexpected|Expected/);
});
