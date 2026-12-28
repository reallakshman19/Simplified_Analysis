import test from 'node:test';import assert from 'node:assert/strict';
import {verifyCii14NativeReview} from '../src/core/geometry/adapters/cii14NativeReview.js';
import {memberNativeText,memberEnvelope} from './fixtures/uxml/cii14-native-member-control.mjs';import {envelope} from './fixtures/uxml/cii14-native-evidence-control.mjs';
test('EF20 native member KPa and bar/MPa variants preserve exact engineering units, material and explicit pointer',async()=>{
 for(const bar of [false,true]){
  const d=await verifyCii14NativeReview(await memberEnvelope({bar})),r=d.memberInputs;assert.equal(r.status,'NATIVE_FIELDS_REVIEWED',r.message);assert.equal(r.rows.length,4);
  const a=r.rows[0];assert.equal(a.pressureVectorsMPa[0],.2);assert.equal(a.pressureVectorsMPa[1],1);assert.equal(a.coldModulusMPa,203400);assert.equal(a.hotModulusRawMPa[0],190000);assert.equal(a.hydroPressureMPa,.5);assert.equal(a.pipeDensityKgM3,7800);assert.equal(a.temperatureOrExpansionRaw[0],350);assert.equal(a.materialId,106);assert.equal(a.explicitCodeId,53);
  assert.equal(r.rows[1].coldModulusMPa,null);assert.equal(r.rows[1].pipeDensityKgM3,null);assert.equal(r.rows[1].explicitCodeId,null);assert.equal(r.rows[2].pipeDensityStatus,'TINY_EXPLICIT_REVIEW_REQUIRED');assert.ok(r.rows[2].pipeDensityKgM3>0&&r.rows[2].pipeDensityKgM3<1);assert.equal(r.authority,'READ_ONLY_ORIGINAL_ORDINALS_NOT_CASE_OR_CODE_SELECTION');
 }
});
test('EF20 inconsistent source unit refuses property interpretation without losing neutral restraint evidence',async()=>{
 const text=memberNativeText().replace('KPa','MPa');const r=await verifyCii14NativeReview(await envelope(undefined,text));assert.equal(r.status,'VERIFIED_ORIGINAL_BYTES');
 // Mutate the actual pressure-unit label (not stress label).
 const a=memberNativeText().split('\r\n'),i=a.indexOf('#$ UNITS');a[i+15]='MPa';const d=await verifyCii14NativeReview(await envelope(undefined,a.join('\r\n')));assert.equal(d.memberInputs.status,'HOLD');assert.equal(d.rows.length,5);
});
