import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeMechanicsProfile} from '../src/3d-analysis/model/sourceMechanics.js';
import {applyLoadCaseEdit,normalizeLoadCases} from '../src/3d-analysis/model/loadCases.js';
import {pcdLocalStiffness3d} from '../src/core/pcd/pcdApi.js';
import {applySourceMechanics,mechanicsWitness,fileMechanicsWitness,fileMechanicsIdentity} from '../src/3d-analysis/solvers/pcdSourceMechanics.js';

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

test('straight-pipe shear adds F*L/GA in both bending directions without changing axial or torsional stiffness',()=>{
 const L=220, EA=2e8,D=3e10,GJ=4e10,GA=2e7,F=10000;
 for(const [t,r] of [[7,11],[8,10]]){
  const solve=(K)=>K[r][r]*F/(K[t][t]*K[r][r]-K[t][r]**2);
  const thin=pcdLocalStiffness3d(L,EA,D,GJ),shear=pcdLocalStiffness3d(L,EA,D,GJ,null,null,{GAy_N:GA,GAz_N:GA});
  assert.ok(Math.abs(solve(shear)-(F*L**3/(3*D)+F*L/GA))<1e-10);
  assert.ok(Math.abs(solve(thin)-F*L**3/(3*D))<1e-10);
  assert.equal(thin[0][0],shear[0][0]);assert.equal(thin[3][3],shear[3][3]);
 }
});

test('file-bound frame basis is one opt-in; mismatch, friction contact and unsupported pressure leave both off',()=>{
 const {input}=fixture(),sourceSha256='1'.repeat(64);
 const n={id:'c',x:200,y:100,z:0};input.geometry.nodes.push(n);
 const a=input.geometry.segments[0];a.type='PIPE'; a.meta.sourceProcess={...a.meta.sourceProcess,sourceComponentId:'P1',accdbSha256:sourceSha256};
 const bend={...a,id:'bnd',type:'ELBOW',startNodeId:'b',endNodeId:'c',meta:{...a.meta,
   sourceProcess:{...a.meta.sourceProcess,sourceComponentId:'B1'},elbow:{sourceElbowId:'B1',radius_mm:100},
   arc:{normal:[0,0,1],sweepRad:Math.PI/2,centerMm:[100,100,0]},bendFactors:{h:.8}}};
 input.geometry.segments.push(bend);input.contactSupports=new Map();
 const at=new Map(input.geometry.nodes.map(p=>[p.id,[p.x,p.y,p.z]]));
 const rows=[a,bend].map(s=>({id:s.id,owner:s.meta.elbow?.sourceElbowId??s.id,material:s.material,
   witness:fileMechanicsWitness(s,at),identity:fileMechanicsIdentity(s),strain:.001,E_MPa:200000,G_MPa:78000,poisson:.292}));
 const rigidity={EA_N:1e8,GJ_Nmm2:1e9,EIy_Nmm2:1e9,EIz_Nmm2:1e9,GAy_N:1e7,GAz_N:1e7};
 const profile={schema:'sa-source-mechanics/v2',source:'unit test',installation_F:70,sourceSha256,scope:'Fixture',rows,
   frameBasis:{method:'LFEA_TIMOSHENKO_V1',source:'unit test',arcs:[{owner:'B1',chordCount:6,rigidity}]}};
 const pref={profile,useProfile:true,useFrameBasis:true,pressure:'TRANSLATION_AND_ROTATION',bend:'APP_D_PRESSURE'};
 const edit=applyLoadCaseEdit({},null,{sourceMechanics:pref}).loadCases;
 assert.equal(normalizeLoadCases(JSON.parse(JSON.stringify(edit))).sourceMechanics.useFrameBasis,true);
 const applied=applySourceMechanics(input,pref,70);
 assert.equal(applied.sourceMechanicsAudit.frameStatus,'APPLIED');
 assert.equal(applied.geometry.segments[0].meta.sourceStraightPipeShear,true);
 assert.deepEqual(applied.geometry.segments[1].meta.sourceArcDiscretization,{owner:'B1',chordCount:6,rigidity});
 assert.equal(applySourceMechanics(input,{...pref,useFrameBasis:false},70).sourceMechanicsAudit.frameStatus,'NOT_SELECTED');
 assert.equal(applySourceMechanics(input,{...pref,pressure:'MEMBRANE_ONLY'},70).sourceMechanicsAudit.frameStatus,'INCOMPATIBLE');
 assert.equal(applySourceMechanics(input,pref,71).sourceMechanicsAudit.frameStatus,'INCOMPATIBLE');
 input.contactSupports.set('a',{friction:.3});
 assert.equal(applySourceMechanics(input,pref,70).sourceMechanicsAudit.frameStatus,'INCOMPATIBLE');
 assert.equal(normalizeMechanicsProfile({...profile,frameBasis:{...profile.frameBasis,arcs:[{owner:'B1',chordCount:6,rigidity:{...rigidity,GAz_N:-1}}]}}),null);
});
