import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeMechanicsProfile} from '../src/3d-analysis/model/sourceMechanics.js';
import {applyLoadCaseEdit,normalizeLoadCases} from '../src/3d-analysis/model/loadCases.js';
import {applySourceMechanics,mechanicsWitness} from '../src/3d-analysis/solvers/pcdSourceMechanics.js';

function fixture(){
 const nodes=[{id:'a',x:0,y:0,z:0},{id:'b',x:100,y:0,z:0}];
 const s={id:'P1',startNodeId:'a',endNodeId:'b',material:'A106 B',
   meta:{pipe:{od_mm:100,wall_mm:5},pressure:{internalMPa:2,axialBasis:'CLOSED_END_EXTENSION'},sourceProcess:{corrosion_mm:1},tOperate:180}};
 const input={geometry:{nodes,segments:[s]},notes:[],baseSettings:{}};
 const witness=mechanicsWitness(s,new Map(nodes.map(n=>[n.id,[n.x,n.y,n.z]])));
 const profile={schema:'sa-source-mechanics/v1',source:'engineering test manifest',installation_F:70,
  rows:[{id:'P1',owner:'P1',material:'A106 B',witness,strain:0.0007,E_MPa:200000,G_MPa:78000,poisson:.292}]};
 return {input,profile};
}

test('explicit source profile survives project normalization but is not enabled on import',()=>{
 const {input,profile}=fixture();
 const edit=applyLoadCaseEdit({},null,{sourceMechanics:{profile}}).loadCases;
 assert.deepEqual(normalizeLoadCases(JSON.parse(JSON.stringify(edit))).sourceMechanics,{profile});
 assert.equal(applySourceMechanics(input,edit.sourceMechanics,70).sourceMechanicsAudit.profileStatus,'NOT_SELECTED');
 assert.equal(input.geometry.segments[0].meta.modulusMPa,undefined);
 const edited=applyLoadCaseEdit({},edit,{componentStiffnessChoices:{}}).loadCases;
 assert.equal(JSON.stringify(normalizeLoadCases(edited)),JSON.stringify(edited));
});

test('applies strain and stiffness only against exact source geometry, material and process',()=>{
 const {input,profile}=fixture(), pref={profile,useProfile:true};
 const result=applySourceMechanics(input,pref,70);
 assert.equal(result.sourceMechanicsAudit.profileStatus,'APPLIED');
 assert.equal(result.geometry.segments[0].meta.thermalStrain,.0007);
 assert.equal(result.geometry.segments[0].meta.modulusMPa,200000);
 for(const mutate of [x=>x.geometry.nodes[1].x++,x=>x.geometry.segments[0].material='A335 P11',x=>x.geometry.segments[0].meta.pressure.internalMPa++]){
   const x=structuredClone(input);mutate(x);
   const stale=applySourceMechanics(x,pref,70);
   assert.equal(stale.sourceMechanicsAudit.profileStatus,'MODEL_MISMATCH');
   assert.equal(stale.geometry.segments[0].meta.thermalStrain,undefined);
 }
 assert.equal(applySourceMechanics(input,pref,71).sourceMechanicsAudit.profileStatus,'MODEL_MISMATCH');
});

test('duplicate, inconsistent and invalid references are rejected without weakening validation',()=>{
 const {profile}=fixture();const r=profile.rows[0];
 for(const bad of [[r,r],[r,{...r,id:'P2',strain:.001}],[{...r,E_MPa:-1}],[{...r,witness:[Infinity]}]]){
   assert.equal(normalizeMechanicsProfile({...profile,rows:bad}),null);
 }
});

test('pressure choice keeps the data for membrane calculation and leaves original untouched',()=>{
 const {input}=fixture();
 const result=applySourceMechanics(input,{pressure:'MEMBRANE_ONLY'},70);
 assert.deepEqual(result.geometry.segments[0].meta.pressure,{internalMPa:2,axialBasis:'MEMBRANE_ONLY'});
 assert.equal(input.geometry.segments[0].meta.pressure.axialBasis,'CLOSED_END_EXTENSION');
 assert.equal(applySourceMechanics(input,{},70),input);
});
