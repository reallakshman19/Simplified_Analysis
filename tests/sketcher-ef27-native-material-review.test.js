import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {ISO_MATERIAL_CODES,ISO_MATERIAL_REVISION} from '../src/sketcher/material/isoMaterialLibrary.js';
import {reviewCii14MaterialCandidates,previewCii14MaterialReview,commitCii14MaterialReview} from '../src/sketcher/adapters/cii14MaterialReview.js';
import {memberEnvelope} from './fixtures/uxml/cii14-native-member-control.mjs';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
const packs=Object.fromEntries(ISO_MATERIAL_CODES.map(c=>[c,JSON.parse(fs.readFileSync(new URL('../public/iso-materials/v1/code-'+c+'.json',import.meta.url)))]));
const get=async c=>packs[c];
const source=rows=>({status:'VERIFIED_ORIGINAL_BYTES',sourceSha256:'synthetic',memberInputs:{status:'NATIVE_FIELDS_REVIEWED',rows}});
const row=(over={})=>({element:1,sourceLine:9,from:10,to:20,materialId:393,explicitCodeId:null,coldModulusMPa:null,poisson:null,pipeDensityKgM3:null,...over});
test('EF27 exact material ID consensus preserves true explicit values and does not infer a missing code',()=>{
 const r=reviewCii14MaterialCandidates(source([row(),row({element:2,materialId:106,explicitCodeId:53,coldModulusMPa:203395,poisson:.292}),row({element:3,pipeDensityKgM3:1e-10,pipeDensityStatus:'TINY_EXPLICIT_REVIEW_REQUIRED'}),row({element:4,materialId:213}),row({element:5,materialId:999999})]),packs);
 assert.deepEqual(Object.values(r.rows[0].properties).map(p=>p.value),[196500,.3,8100]);
 assert.equal(r.rows[1].codeDisposition,'DECLARED_CODE_HAS_NO_MATCH');assert.deepEqual(Object.values(r.rows[1].properties).map(p=>p.value),[203395,.292,7800]);
 assert.equal(r.rows[2].properties.pipeDensityKgM3.value,1e-10);assert.equal(r.rows[2].properties.pipeDensityKgM3.basis,'NATIVE_EXPLICIT_TINY_REVIEW');
 assert.equal(r.rows[3].properties.poisson.value,null);assert.equal(r.rows[3].properties.poisson.basis,'AMBIGUOUS_OR_INVALID_HOLD');
 assert.equal(r.rows[4].properties.coldModulusMPa.basis,'NO_MATERIAL_ID_HOLD');assert.equal(r.analysisRelease,'BLOCKED');
 assert.throws(()=>reviewCii14MaterialCandidates(source([row()]),{...packs,'3':{...packs['3'],revision:'wrong'}}),/revision/);
});
test('EF27 actual native envelope review transaction is source-only, undoable, stale refused',async()=>{
 const raw=await memberEnvelope(),s={...prepareSourceImport('uxml',raw),interactionMode:'edit',history:{past:[],future:[]},modelRevision:1,interactionEpoch:1};
 assert.equal((await previewCii14MaterialReview(s,false,get)).ok,false);
 const p=await previewCii14MaterialReview(s,true,get);assert.ok(p.ok,p.reason);
 assert.equal(p.receipt.libraryRevision,ISO_MATERIAL_REVISION);const t=commitCii14MaterialReview(s,p);assert.ok(t);assert.equal(t.nodes,undefined);assert.equal(t.segments,undefined);assert.equal(t.sourceModel.rawText,raw);assert.equal(t.history.past.at(-1).sourceModel,s.sourceModel);assert.equal(commitCii14MaterialReview({...s,modelRevision:2},p),null);
 assert.equal((await previewCii14MaterialReview({...s,...t},true,get)).ok,false);
 assert.equal((await previewCii14MaterialReview(s,true,async c=>{if(c==='3')throw Error('hash mismatch');return get(c);})).ok,false);
});
test('EF27 source reviewed UXML reproduces exact material receipt and tampering is refused',async()=>{
 const {prepareCii14ReviewedExchange,exportUnchangedCii14ReviewedExchange}=await import('../src/sketcher/adapters/cii14ReviewedExchange.js');
 // Use the already checked-in synthetic EF25 fixture. Build the additional
 // receipt in memory; never publish a second source-containing archive.
 const base=fs.readFileSync(new URL('fixtures/uxml/cii14-reviewed-pts-roundtrip-control.uxml',import.meta.url),'utf8');
 const original=await prepareCii14ReviewedExchange(base);
 const {verifyCii14NativeReview}=await import('../src/core/geometry/adapters/cii14NativeReview.js');
 const receipt=reviewCii14MaterialCandidates(await verifyCii14NativeReview(original.sourceModel.rawText),packs);
 const esc=x=>x.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
 const raw=base.replace('&quot;exactElbowReviews&quot;:', '&quot;materialReview&quot;:'+esc(JSON.stringify(receipt))+',&quot;exactElbowReviews&quot;:');assert.notEqual(raw,base);
 const s=await prepareCii14ReviewedExchange(raw,{materialPackLoader:get});assert.ok(s.sourceModel.cii14GeometryReview.materialReview);assert.equal(exportUnchangedCii14ReviewedExchange(s),raw);
 const bad=raw.replace('&quot;libraryRevision&quot;:&quot;'+ISO_MATERIAL_REVISION+'&quot;','&quot;libraryRevision&quot;:&quot;wrong&quot;');assert.notEqual(bad,raw);
 await assert.rejects(prepareCii14ReviewedExchange(bad,{materialPackLoader:get}),/cold material review differs/);
});
