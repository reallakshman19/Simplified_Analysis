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

test('Appendix D factor pressure and modulus affect only displacement-range factors, and preserve junctions and explicit SIFs',()=>{
 const {input}=fixture(),s=input.geometry.segments[0];
 s.type='ELBOW';
 const h=18.26259994506836*381/((273-18.26259994506836)/2)**2;
 Object.assign(s.meta,{pipe:{od_mm:273,wall_mm:18.26259994506836},arc:{},
   elbow:{sourceElbowId:'example',radius_mm:381,i_i:.9/h**(2/3),i_o:.75/h**(2/3)},
   bendFactors:{h,flexibilityInPlane:3.8,flexibilityOutOfPlane:3.8},
   codeProperties:{rangeInPlane:.9/h**(2/3),rangeOutOfPlane:.75/h**(2/3),sustainedInPlane:1.18,sustainedOutOfPlane:1, factorSource:'original'}});
 const range={method:'APP_D_PRESSURE',pressureMPa:11.6,modulusMPa:203395.008,source:'Reviewed reference'};
 const args=applyLoadCaseEdit({},null,{sourceMechanics:{rangeBendSif:range}}).loadCases;
 const setting=normalizeLoadCases(JSON.parse(JSON.stringify(args))).sourceMechanics;
 assert.deepEqual(setting.rangeBendSif,range);
 for(const bad of [{pressureMPa:''},{pressureMPa:-1},{modulusMPa:0},{source:' '}])
   assert.equal(normalizeLoadCases({...args,sourceMechanics:{rangeBendSif:{...range,...bad}}}).sourceMechanics.rangeBendSif,undefined);
 const out=applySourceMechanics(input,setting,70), m=out.geometry.segments[0].meta;
 assert.deepEqual({...m,codeProperties:s.meta.codeProperties},s.meta);
 assert.ok(Math.abs(m.codeProperties.rangeInPlane-1.507928729)<4e-7);
 assert.ok(Math.abs(m.codeProperties.rangeOutOfPlane-1.256607413)<4e-7);
 assert.equal(m.codeProperties.sustainedInPlane,1.18);
 assert.equal(m.codeProperties.factorSource,'original');
 assert.match(m.codeProperties.rangeFactorSource,/11.6 MPa and modulus 203395.008 MPa/);
 assert.equal(out.sourceMechanicsAudit.rangeBendSif.bends[0].status,'APPLIED');
 const zero=applySourceMechanics(input,{rangeBendSif:{...range,pressureMPa:0}},70);
 assert.equal(zero.geometry.segments[0].meta.codeProperties.rangeInPlane,s.meta.codeProperties.rangeInPlane);
 s.meta.sourceProcess.accdbSha256='f'.repeat(64);
 assert.equal(applySourceMechanics(input,setting,70).sourceMechanicsAudit.rangeBendSif.bends[0].status,'SOURCE_JUNCTIONS_NOT_REVIEWED');
 s.meta.elbow.sourceSifChecked=true;
 s.meta.elbow.explicitSif=true;
 for(const [status,junction] of [['EXISTING_FACTORS_RETAINED',undefined],['JUNCTION_NOT_CORRECTED',{node:'77',types:[3]}]]){
  s.meta.elbow.attachedSif=junction;
  const retained=applySourceMechanics(input,setting,70);
  assert.deepEqual(retained.geometry.segments[0].meta.codeProperties,s.meta.codeProperties);
  assert.equal(retained.sourceMechanicsAudit.rangeBendSif.bends[0].status,status);
 }
});

test('opt-in source thermal curve, elastic authority and smooth 90 K remain independent',()=>{
 const {input}=fixture(), s=input.geometry.segments[0];
 s.material='A106 Grade B';s.type='ELBOW';
 const od=168.27499389648438,t=10.972800254821777,R=228.59999084472656,h=t*R/((od-t)/2)**2;
 Object.assign(s.meta,{tOperate:248,pipe:{od_mm:od,wall_mm:t},pressure:{internalMPa:11.6},
   sourceProcess:{accdbSha256:'f'.repeat(64),accdbElastic:{E_MPa:203395.008,poisson:.292,material:'A106 Gr B'}},
   arc:{sweepRad:Math.PI/2},elbow:{sourceElbowId:'arc',radius_mm:R,sourceBendEnds:{pointer:2,count:0,explicitK:null}},
   bendFactors:{h,flexibilityInPlane:1.65/h,flexibilityOutOfPlane:1.65/h,sifInPlane:1.6,sifOutOfPlane:1.3},
   codeProperties:{rangeInPlane:1.6,rangeOutOfPlane:1.3,sustainedInPlane:1.2}});
 const raw={bend:'B31J_SMOOTH90_PRESSURE',thermalCurve:'B313_2022_C1M_A106B',useAccdbElastic:true};
 const lc=applyLoadCaseEdit({},null,{sourceMechanics:raw}).loadCases;
 assert.deepEqual(normalizeLoadCases(JSON.parse(JSON.stringify(lc))).sourceMechanics,raw);
 const applied=opts=>applySourceMechanics({...input,notes:[]},opts,69.8);
 const m=applied(raw).geometry.segments[0].meta, original=s.meta;
 assert.ok(Math.abs(m.thermalStrain-.00121449)<1e-12);
 assert.equal(m.modulusMPa,203395.008);
 assert.ok(Math.abs(m.bendFactors.flexibilityInPlane-3.058033)<1e-6);
 assert.equal(m.bendFactors.sifInPlane,1.6);
 assert.deepEqual(m.codeProperties,original.codeProperties);
 assert.deepEqual(m.pressure,original.pressure);
 assert.equal(applied({thermalCurve:raw.thermalCurve}).geometry.segments[0].meta.bendFactors,original.bendFactors);
 assert.equal(applied({bend:raw.bend,useAccdbElastic:true}).geometry.segments[0].meta.thermalStrain,undefined);
 for(const ends of [undefined,{count:1,explicitK:null},{count:0,explicitK:4.2}]){
   original.elbow.sourceBendEnds=ends;
   const g=applied(raw);
   assert.equal(g.geometry.segments[0].meta.bendFactors,original.bendFactors);
   assert.equal(g.sourceMechanicsAudit.smooth90Skipped.length,1);
 }
 original.elbow.sourceBendEnds={pointer:2,count:0,explicitK:null};original.arc.sweepRad=Math.PI/4;
 assert.equal(applied(raw).geometry.segments[0].meta.bendFactors,original.bendFactors);
 s.material='A312 TP316';
 assert.equal(applied({thermalCurve:raw.thermalCurve,useAccdbElastic:true}).sourceMechanicsAudit.thermalCurve.applied,0);
 assert.equal(applied({useAccdbElastic:true}).sourceMechanicsAudit.accdbElastic.applied,0);
});

test('bounded expansion uses the two endpoint strains and never extrapolates',async()=>{
 const {appendixCStrain}=await import('../src/3d-analysis/solvers/pcdSourceOptions.js');
 assert.ok(Math.abs(appendixCStrain('ASTM A106 GR. B',120,21)+.00121449)<1e-12);
 assert.ok(Math.abs(appendixCStrain('A106B',50,75)-.0003005)<1e-12);
 assert.equal(appendixCStrain('A106 B',19,120),null);
 assert.equal(appendixCStrain('A106 B',20,151),null);
 assert.equal(appendixCStrain('unknown',20,120),null);
});
