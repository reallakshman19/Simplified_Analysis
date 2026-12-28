import test from 'node:test';import assert from 'node:assert/strict';import {envelope,nativeText} from './fixtures/uxml/cii14-native-evidence-control.mjs';
import {verifyCii14NativeReview,matchNativeCiiReviewRow} from '../src/core/geometry/adapters/cii14NativeReview.js';import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';import {buildSupportReview} from '../src/sketcher/commands/supportMapper.js';import {buildSketchAnalysisInput} from '../src/sketcher/adapters/sketchAnalysisInput.js';import {liveCii14IssueWitness} from '../src/core/geometry/adapters/cii14SourceIssues.js';
test('original neutral bytes verify; exact numeric zero retained, overloaded fields uninterpreted, connected node remains distinct',async()=>{
 const raw=await envelope(),x=await verifyCii14NativeReview(raw);assert.equal(x.status,'VERIFIED_ORIGINAL_BYTES',x.message);assert.equal(x.rows.length,5);assert.equal(x.hangerCount,1);assert.equal(x.sourceSha256,Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(nativeText()))).toString('hex'));
 const u=x.rows.find(r=>r.type===36);assert.equal(u.field4,12);assert.equal(u.field5,500);assert.equal(u.gapMm,null);assert.equal(u.frictionCoefficient,null);
 const cn=x.rows.find(r=>r.cnode===60);assert.equal(cn.classification,'CONNECTED_NODE');assert.equal(cn.gapMm,null);
 const s=prepareSourceImport('uxml',raw),m=buildSupportReview(s).filter(r=>r.recordId==='SUP'),record=s.sourceModel.records.find(r=>r.id==='SUP');assert.equal(m.length,3);
 for(const r of m){const w=matchNativeCiiReviewRow(x,r,record);assert.equal(w.status,'MATCHED_EXPLICIT_NATIVE_FIELD');assert.equal(w.row.gapMm,r.kind==='LINESTOP'?1:0);}
 assert.equal(s.sourceModel.cii14GeometryReview.analysisRelease,'BLOCKED');assert.equal(s.sourceModel.rawText,raw);
 assert.equal((await verifyCii14NativeReview(raw.replace('geometry-review-only','changed-review-only'))).status,'HOLD');
 assert.equal((await verifyCii14NativeReview(await envelope(undefined,nativeText().replace('mm.','in.')))).status,'HOLD');
});
test('original diagnostic slots become exact read-only source-review issues, without resolving source HOLD',async()=>{
 const s=prepareSourceImport('uxml',await envelope());const rows=s.sourceModel.cii14GeometryReview.sourceIssues;
 const u=rows.find(r=>r.category==='UNMAPPED_RESTRAINT'),c=rows.find(r=>r.category==='CONNECTED_RESTRAINT');assert.equal(u.slot.type,36);assert.deepEqual(c.stations,[10,60]);assert.equal(rows.filter(r=>r.category==='HANGER').length,1);
 const witness=liveCii14IssueWitness(c,s.nodes,s.segments,s.sourceModel.records);assert.equal(witness.nodeIds.length,2);assert.notEqual(witness.nodeIds[0],witness.nodeIds[1]);
 const data=buildSketchAnalysisInput(s);const diagnostics=data.settings.sourceDiagnostics.filter(d=>d.code==='CII14_NATIVE_SOURCE_ISSUE');assert.ok(diagnostics.some(d=>d.data.sourceRecordId===u.id));assert.ok(data.settings.sourceCriticalHolds.length);assert.equal(data.settings.deferRun,true);
});
