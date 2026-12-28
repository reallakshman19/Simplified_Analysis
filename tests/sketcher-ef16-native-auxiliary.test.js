import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyCii14NativeReview} from '../src/core/geometry/adapters/cii14NativeReview.js';
import {envelope} from './fixtures/uxml/cii14-native-evidence-control.mjs';
import {nativeAuxText,auxiliaryEnvelope} from './fixtures/uxml/cii14-native-auxiliary-control.mjs';
test('EF16 verified native bilinear input uses N/cm not N/mm and preserves original directional law',async()=>{
 const r=await verifyCii14NativeReview(await auxiliaryEnvelope());assert.equal(r.status,'VERIFIED_ORIGINAL_BYTES',r.message);
 assert.deepEqual(r.stiffnessUnits,{label:'N/cm',toNPerMm:.1});
 const b=r.rows.find(x=>x.type===36);assert.equal(b.bilinear.status,'DECLARED_LAW_REVIEW_ONLY');assert.equal(b.bilinear.typeName,'X2');assert.equal(b.bilinear.k1NPerMm,10);assert.ok(Math.abs(b.bilinear.k2NPerMm-1.2)<1e-12);assert.equal(b.bilinear.fyN,500);assert.equal(b.frictionCoefficient,null);assert.equal(b.gapMm,null);
 const bad=await verifyCii14NativeReview(await envelope(undefined,nativeAuxText().replace('N./cm.','UNITS UNKNOWN')));assert.equal(bad.rows.find(x=>x.type===36).bilinear.status,'HOLD_LAW_OR_UNIT_UNQUALIFIED');assert.equal(bad.rows.find(x=>x.type===36).bilinear.k1NPerMm,null);
});
test('EF16 occupied native vectors preserve missing/free DOF, explicit zero, signed force and moment conversion',async()=>{
 const r=await verifyCii14NativeReview(await auxiliaryEnvelope());
 assert.equal(r.forces.status,'NATIVE_FIELDS_REVIEWED',r.forces.message);assert.equal(r.displacements.status,'NATIVE_FIELDS_REVIEWED',r.displacements.message);
 assert.deepEqual(r.displacements.rows[0].vectors[0].values,[35,null,0,null,null,null]);assert.deepEqual(r.displacements.rows[0].vectors[1].values,[null,null,null,null,null,null]);assert.equal(r.displacements.rows.length,1);assert.equal(r.forces.rows.length,1);
 assert.deepEqual(r.forces.rows[0].vectors[0].values,[1,-2,3,4000,-5000,6000]);assert.equal(r.forces.rows[0].node,30);assert.equal(r.displacements.rows[0].node,40);
 const bad=await verifyCii14NativeReview(await envelope(undefined,nativeAuxText().replace('N.m.','kN.m.')));assert.equal(bad.forces.status,'HOLD');
});
test('EF16 native material IDs, code IDs and undesigned spring are evidence not new analysis authority',async()=>{
 const r=await verifyCii14NativeReview(await auxiliaryEnvelope());
 assert.deepEqual(r.misc.materialCounts,{106:3,177:1});assert.deepEqual(r.allowables.codeIds,[53]);assert.equal(r.misc.hangerStatus,'NATIVE_HANGER_REVIEWED');
 const h=r.misc.hangers[0];assert.equal(h.node,40);assert.equal(h.designStatus,'DESIGN_REQUIRED_NOT_PREDEFINED');assert.equal(h.coldLoadN,0);assert.equal(h.rateNPerMm,0);assert.equal(h.constantEffortN,0);assert.equal(h.allowedVariationPct,25);assert.equal(r.authority,'READ_ONLY_INTEGRITY_NOT_ENGINEERING_RELEASE');
});
