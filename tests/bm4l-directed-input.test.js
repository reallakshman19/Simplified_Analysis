import test from 'node:test';
import assert from 'node:assert/strict';
import {previewSupportDecision} from '../src/sketcher/commands/supportMapper.js';
import {loadCaseInput,describeFailedPcdCase} from '../src/3d-analysis/solvers/pcdLoadCases.js';
import {bindDirectedReducer} from '../src/3d-analysis/solvers/pcdDirectedReducer.js';
import {codeSetup} from '../src/3d-analysis/solvers/pcdCodeStress.js';
import {uxmlStiffness} from '../src/core/geometry/adapters/uxmlStiffness.js';
import {uxmlProcessProperties} from '../src/core/geometry/adapters/uxmlProcess.js';
import {fileMechanicsWitness,fileMechanicsIdentity,mechanicsWitness,applySourceMechanics} from '../src/3d-analysis/solvers/pcdSourceMechanics.js';
import {FILE_MECHANICS_SCHEMA,normalizeSourceMechanics} from '../src/3d-analysis/model/sourceMechanics.js';
import {segmentMass} from '../src/3d-analysis/solvers/segmentMass.js';
import {elbowArcs} from '../src/3d-analysis/solvers/pcdArcs.js';

const rest={format:'uxml',live:true,manual:false,kind:'REST',sense:'two-way',upAxis:'Z',direction:[0,0,1],values:{},hosts:[]};
test('two-way rest retains both reaction senses; a legacy rest still lifts off',()=>{
  const assigned=previewSupportDecision(rest);
  const nodes={A:{point:{x_mm:0,y_mm:0,z_mm:0}},B:{point:{x_mm:1000,y_mm:0,z_mm:0}}};
  const segments=[{id:'P',type:'PIPE',startNode:'A',endNode:'B',length_mm:1000,pipe:{od_mm:100,wall_mm:5,materialDensity_kg_m3:7800}}];
  const make=s=>loadCaseInput({nodes,segments,supports:[{...s,type:'support',nodeId:'B',id:'S'}]},{elbows:'CHORDS'});
  const two=make(assigned);
  assert.equal(two.geometry.nodes.find(n=>n.id==='B').meta.sketcherSupport.restraint.z,true);
  assert.equal(two.contactSupports.size,0);
  const one=make(previewSupportDecision({...rest,sense:'one-way'}));
  assert.equal(one.geometry.nodes.find(n=>n.id==='B').meta.sketcherSupport.restraint.z,false);
  assert.equal(one.baseSettings.nodeOverrides.B.contact.sign,1);
  const friction=previewSupportDecision({...rest,values:{friction:.3}});
  assert.equal(friction.frictionFactor,.3);
  const twoFriction=make(friction);
  assert.equal(twoFriction.baseSettings.nodeOverrides.B.contact.bilateral,true);
  assert.equal(twoFriction.geometry.nodes.find(n=>n.id==='B').meta.sketcherSupport.restraint.z,false);
  const changedUp=loadCaseInput({nodes,segments,supports:[{...friction,type:'support',nodeId:'B',id:'S'}]},{elbows:'CHORDS',verticalAxis:'Y'});
  assert.equal(changedUp.baseSettings.nodeOverrides.B.contact.axis,'z','changing gravity does not rotate an already assigned source hold');
  assert.throws(()=>previewSupportDecision({...rest,values:{gap:1}}),/zero gap/);
  assert.equal(previewSupportDecision({...rest,values:{friction:.3}},{kind:'REST',sense:'two-way',axis:'Z',friction:0}).bilateralVerticalAxis,'Z');
});
test('only the supported ANC evidence label is accepted, not a coupled anchor',()=>{
  const anchor={...rest,kind:'ANCHOR',declared:{kind:'ANCHOR',frame:'GLOBAL',direction:null,sourceType:'ANC'}};
  assert.equal(Object.values(previewSupportDecision(anchor).restraint).filter(Boolean).length,6);
  assert.throws(()=>previewSupportDecision({...anchor,declared:{...anchor.declared,cnode:940}}),/explicit fixed global anchor/);
});
const process={format:'UXML',temperature_C:120,pressure_MPa:11.6,metalDensity_kg_m3:7800,fluidDensity_kg_m3:70,insulation_mm:10,insulationDensity_kg_m3:100};
const pipe={od_mm:88.9,wall_mm:7.62,material:'A106 Grade B'};
test('directed reducer keeps the larger outlet, uses tapered mass path, and refuses a stale section',()=>{
  const s={id:'E75',type:'PIPE',startNodeId:'A',endNodeId:'B',meta:{pipe,massKg:3.4,sourceProcess:process}};
  const m={id:'E75',startNode:'A',endNode:'B',type:'REDUCER-CONCENTRIC',length_mm:100,sourceProcess:process,
    sourceReducer:{version:1,source:'CAESAR_ACCDB',sourceId:'E75',startNode:'A',endNode:'B',spanMm:100,
      inletOdMm:88.9,inletWallMm:7.62,outletOdMm:168.3,outletWallMm:10.97,wallBasis:'UNIQUE_MATCHING_DOWNSTREAM'}};
  const a=bindDirectedReducer(s,m,[]);
  assert.equal(a.type,'REDUCER');
  assert.equal(a.meta.pipe.od_mm,88.9);
  assert.equal(a.meta.outletOdMm,168.3);
  assert.equal(a.meta.outletWallMm,10.97);
  assert.equal(a.meta.fluidDensityKgM3,70);
  assert.equal(Object.hasOwn(a.meta,'massKg'),false);
  assert.equal(bindDirectedReducer(s,{...m,length_mm:99},[]),s);
  assert.equal(bindDirectedReducer({...s,endNodeId:'C'},m,[]).type,'PIPE');
});
test('declared tangents keep a real 0.2 mm straight span, but not an overlap',()=>{
  const n=(id,x,y)=>({id,x,y,z:0,meta:{}});
  const span=(id,startNodeId,endNodeId)=>({id,startNodeId,endNodeId,type:'PIPE',meta:{pipe,massKg:1}});
  const sourceElbows=new Map([['B',[{sourceId:'source-bend',corner:[0,0,0],tangents:[[-200,0,0],[0,200,0]],pipe,process}]]]);
  const build=x=>elbowArcs({nodes:[n('A',x,0),n('B',0,0),n('C',0,1000)],segments:[span('P','A','B'),span('Q','B','C')]},{sourceElbows,installationF:69.8});
  assert.equal(build(-200.2).corners.size,1);
  assert.equal(build(-200).corners.size,0);
  assert.equal(build(-199.9).corners.size,0);
});

test('failed numerical equilibrium takes precedence over unrelated fitting advisories',()=>{
  const frame={results:{freeResidualMax:36.9605},warnings:['E75: local fitting stress factors unavailable']};
  assert.match(describeFailedPcdCase({frame},.08856),/36.96 N exceeds the 0.08856 N limit/);
  assert.match(describeFailedPcdCase({frame:{warnings:['Singular matrix']}},.08856),/Singular/);
});

test('source-backed stress reporting preserves taper ownership, dimensions and distributed mass',()=>{
 const n=(id,x,y)=>({id,x,y,z:0,meta:{}});
 const taper={id:'E11',type:'REDUCER',startNodeId:'a',endNodeId:'b',meta:{pipe,outletOdMm:168.3,outletWallMm:10.97,sourceCorrosionMm:1}};
 const next={id:'E12',type:'PIPE',startNodeId:'b',endNodeId:'c',meta:{pipe,massKg:2}};
 const model={nodes:{a:{point:{x_mm:0,y_mm:0,z_mm:0}},b:{point:{x_mm:100,y_mm:0,z_mm:0}},c:{point:{x_mm:100,y_mm:100,z_mm:0}}},segments:[{...taper,startNode:'a',endNode:'b'},{...next,startNode:'b',endNode:'c'}]};
 const geometry={nodes:[n('a',0,0),n('b',100,0),n('c',100,100)],segments:[taper,next]};
 const reported=codeSetup(model,{geometry,useMemberProcess:true,find:id=>id},{edition:'TEST'});
 assert.deepEqual(reported.geometry.nodes,geometry.nodes);
 assert.deepEqual(reported.geometry.segments.map(s=>{const {codeProperties,...meta}=s.meta;return {...s,meta};}),[taper,next]);
 assert.equal(reported.geometry.segments[0].meta.codeProperties.internalAllowanceMm,1);
 assert.equal(reported.pieceOf.E11.zone,'reducer');
});

test('generic rigid BM4_L span imports without borrowing a flange or valve type',()=>{
  const c={id:'E77',type:'PIPE',rawAttributes:{
    'DRY-MASS-KG':3000/9.80665,'ACCDB-SHA256':'a'.repeat(64),
    'ACCDB-SOURCE-RECORD':JSON.stringify({accdbElementId:77,fromNodeId:'22115',toNodeId:'22120',rawAttributes:{RIGID_PTR:17}}),
    'ENGINEERING-STIFFNESS':JSON.stringify({version:1,basis:'EQUIVALENT_CIRCULAR_SECTION',od_mm:365.8,wall_mm:109.7,
      physical:{od_mm:168.3,wall_mm:10.97,length_mm:300},source:'BM4_L fixture record',
      rigid:{basis:'CAESAR_ACCDB_UNSPECIFIED',pointer:17,bodyWeightN:3000}}),
  }};
  const s={id:'E77',type:'PIPE',meta:{od_mm:168.3,wall_mm:10.97}};
  const topology={kind:'SPAN',i:'22115',j:'22120'};
  const parsed=uxmlStiffness(c,s,1,300,topology).value;
  assert.equal(parsed.owner.type,'PIPE');
  assert.equal(parsed.rigid.pointer,17);
  const {properties}=uxmlProcessProperties(c,true,parsed.rigid);
  assert.deepEqual(properties.component,{componentWeight_kg:3000/9.80665,weightIncludesBody:true});
  const check=(count,length,t)=>assert.equal(uxmlStiffness(c,s,count,length,t).value,undefined);
  check(2,300,topology);check(1,301,topology);check(1,300,{...topology,j:'other'});check(1,300,null);
  assert.equal(uxmlProcessProperties(c,true).properties.component,undefined);
  c.rawAttributes['DRY-MASS-KG']=1;
  check(1,300,topology);
});
test('generic rigid gravity uses whole body, physical bore and rigid insulation with no double count',()=>{
  const s={id:'R',type:'PIPE',length_mm:300,pipe:{od_mm:168.3,wall_mm:10.97,materialDensity_kg_m3:7800},
    contents:{fluidDensity_kg_m3:70},insulation:{thickness_mm:80,density_kg_m3:210},
    sourceStiffness:{rigid:{basis:'CAESAR_ACCDB_UNSPECIFIED'}},
    component:{weightIncludesBody:true,componentWeight_kg:3000/9.80665}};
  const mass=segmentMass(s);
  const expected=3000+9.80665*.3*Math.PI/4*(70*(.1683-2*.01097)**2+1.75*210*((.1683+2*.08)**2-.1683**2));
  assert.ok(Math.abs(mass.knownWeight_N-expected)<1e-9);
  assert.equal(mass.masses.metalMass_kg,0);
  assert.equal(segmentMass({...s,component:{...s.component,componentWeight_kg:0}}).knownWeight_N,0);
  assert.ok(segmentMass({...s,sourceStiffness:null}).knownWeight_N<mass.knownWeight_N);
});

test('Params preserves explicit Bourdon mode and leaves older pressure behavior unchanged',()=>{
  for(const pressure of ['TRANSLATION','TRANSLATION_AND_ROTATION','MEMBRANE_ONLY'])
    assert.equal(normalizeSourceMechanics({pressure}).pressure,pressure);
  assert.deepEqual(normalizeSourceMechanics({pressure:'CLOSED_END_EXTENSION'}),{});
  const notes=[];
  assert.deepEqual(normalizeSourceMechanics({pressure:'UNKNOWN'},notes),{});
  assert.equal(notes.length,1);
});

test('file-bound material profile applies to an exact taper only when explicitly enabled',()=>{
  const sourceSha256='a'.repeat(64);
  const model={geometry:{nodes:[{id:'A',x:0,y:0,z:0},{id:'B',x:100,y:0,z:0}],segments:[
    {id:'E75',type:'REDUCER',startNodeId:'A',endNodeId:'B',material:'A106 Grade B',meta:{pipe:{od_mm:90,wall_mm:5},
      outletOdMm:120,outletWallMm:8,tOperate:248,pressure:{internalMPa:11.6},
      sourceProcess:{sourceComponentId:'E75',accdbSha256:sourceSha256,corrosion_mm:1}}},
  ]},notes:[],baseSettings:{}};
  const s=model.geometry.segments[0],at=new Map([['A',[0,0,0]],['B',[100,0,0]]]);
  const row={id:'E75',owner:'E75',material:s.material,identity:fileMechanicsIdentity(s),witness:fileMechanicsWitness(s,at),strain:.00121,E_MPa:203395,G_MPa:78713,poisson:.292};
  const profile={schema:FILE_MECHANICS_SCHEMA,source:'Fixture',scope:'File only',sourceSha256,installation_F:69.8,rows:[row]};
  const run=(m,settings,F=69.8)=>applySourceMechanics(structuredClone(m),settings,F);
  assert.equal(run(model,{profile,useProfile:false}).sourceMechanicsAudit.profileStatus,'NOT_SELECTED');
  const applied=run(model,{profile,useProfile:true});
  assert.equal(applied.sourceMechanicsAudit.profileStatus,'APPLIED');
  assert.equal(applied.geometry.segments[0].meta.thermalStrain,.00121);
  assert.equal(applied.geometry.segments[0].meta.modulusMPa,203395);
  const stale=[m=>m.geometry.segments[0].meta.outletWallMm+=.1,
    m=>m.geometry.segments[0].meta.outletOdMm+=.1,
    m=>m.geometry.segments[0].meta.sourceProcess.accdbSha256='b'.repeat(64),
    m=>m.geometry.segments[0].meta.tOperate+=1,
    m=>m.geometry.nodes[1].x+=.1];
  for(const change of stale){const altered=structuredClone(model);change(altered);const r=run(altered,{profile,useProfile:true});
    assert.equal(r.sourceMechanicsAudit.profileStatus,'MODEL_MISMATCH');
    assert.equal(r.geometry.segments[0].meta.thermalStrain,undefined);}
  assert.equal(run(model,{profile,useProfile:true},71).sourceMechanicsAudit.profileStatus,'MODEL_MISMATCH');
  const old={schema:'sa-source-mechanics/v1',source:'Old',installation_F:69.8,rows:[{...row,witness:mechanicsWitness(s,at)}]};
  assert.equal(run(model,{profile:old,useProfile:true}).sourceMechanicsAudit.profileStatus,'MODEL_MISMATCH');
});

test('file source tee applies only with a verified three-member junction and two matching run thermal inputs',()=>{
  const sourceSha256='b'.repeat(64);
  const nodes=[{id:'A',x:-100,y:0,z:0},{id:'J',x:0,y:0,z:0},{id:'B',x:100,y:0,z:0},{id:'C',x:0,y:100,z:0}];
  const make=(id,startNodeId,endNodeId)=>({id,type:'PIPE',startNodeId,endNodeId,material:'A106',
    meta:{pipe:{od_mm:40,wall_mm:4},tOperate:248,pressure:{internalMPa:2},
    sourceProcess:{sourceComponentId:id,accdbSha256:sourceSha256}}});
  const segments=[make('R1','A','J'),make('R2','J','B'),make('BR','J','C')];
  const at=new Map(nodes.map(n=>[n.id,[n.x,n.y,n.z]]));
  const makeRow=s=>({id:s.id,owner:s.id,material:s.material,identity:fileMechanicsIdentity(s),
    witness:fileMechanicsWitness(s,at),strain:.00121,E_MPa:203395,G_MPa:78713,poisson:.292});
  const profile={schema:FILE_MECHANICS_SCHEMA,source:'Fixture',scope:'File only',sourceSha256,installation_F:69.8,
    rows:segments.map(makeRow),tees:[{nodeId:'J',branchId:'BR',end:'START',
      runIds:['R1','R2'],offsetMm:[0,20,0],referenceY:[1,0,0],spring_NmmPerRad:100000,source:'Test'}]};
  const apply=(p,useTees)=>applySourceMechanics({geometry:{nodes,segments},notes:[],baseSettings:{}},{profile:p,useProfile:true,useTees},69.8);
  assert.equal(apply(profile,false).geometry.segments[2].meta.sourceTeeEnd,undefined);
  const enabled=apply(profile,true);
  assert.equal(enabled.sourceMechanicsAudit.teeStatus,'APPLIED');
  assert.deepEqual(enabled.geometry.segments[2].meta.sourceTeeEnd.offsetMm,[0,20,0]);
  assert.equal(enabled.geometry.nodes.length,nodes.length);
  const bad=structuredClone(profile);bad.rows[0].strain=.001;
  assert.equal(apply(bad,true).sourceMechanicsAudit.teeStatus,'MODEL_MISMATCH');
  const wrong=structuredClone(profile);wrong.tees[0].offsetMm=[20,0,0];
  assert.equal(apply(wrong,true).geometry.segments[2].meta.sourceTeeEnd,undefined);
});

test('source-backed CAESAR valve and flange use rigid insulation, not generic catalog bodies',()=>{
  const topology={kind:'SPAN',i:'10',j:'20'};
  for(const [type,label] of [['VALVE','Valve'],['FLANGE','Flange Pair']]){
    const record={accdbElementId:77,fromNodeId:'10',toNodeId:'20',rawAttributes:{RIGID_PTR:3},
      childFeatures:[{kind:'RIGID',rawAttributes:{TYPE:label,WEIGHT:4000}}]};
    const raw={'DRY-MASS-KG':4000/9.80665,'ACCDB-SHA256':'a'.repeat(64),'ACCDB-SOURCE-RECORD':JSON.stringify(record)};
    const parsed=(attributes=raw,span=topology,single=true)=>uxmlProcessProperties({id:'E77',type,rawAttributes:attributes},single,undefined,span).properties;
    const props=parsed();
    const s={id:'E77',type,length_mm:1100,pipe:{od_mm:273,wall_mm:9.27,materialDensity_kg_m3:7800},
      contents:{fluidDensity_kg_m3:965},insulation:{thickness_mm:63.5,density_kg_m3:50},component:props.component};
    const native=segmentMass(s),rigid=segmentMass({...s,sourceProcess:props.sourceProcess});
    assert.equal(props.sourceProcess.caesarRigidWeight.pointer,3);
    assert.equal(rigid.masses.insulationMass_kg,1.75*native.masses.insulationMass_kg);
    assert.equal(rigid.masses.fluidMass_kg,native.masses.fluidMass_kg);
    assert.equal(rigid.masses.componentMass_kg,native.masses.componentMass_kg);
    assert.equal(rigid.masses.metalMass_kg,0);
    assert.deepEqual(segmentMass({...s,id:'other',sourceProcess:props.sourceProcess}),native);
    assert.equal(parsed(raw,{...topology,j:'30'}).sourceProcess.caesarRigidWeight,undefined);
    assert.equal(parsed(raw,topology,false).sourceProcess.caesarRigidWeight,undefined);
    assert.equal(parsed({...raw,'ACCDB-SHA256':'a'}).sourceProcess.caesarRigidWeight,undefined);
    assert.equal(parsed({...raw,'ACCDB-SOURCE-RECORD':JSON.stringify({...record,childFeatures:[]})}).sourceProcess.caesarRigidWeight,undefined);
    const zero=parsed({...raw,'DRY-MASS-KG':0,'ACCDB-SOURCE-RECORD':JSON.stringify({...record,childFeatures:[{kind:'RIGID',rawAttributes:{TYPE:label,WEIGHT:0}}]})});
    assert.equal(segmentMass({...s,sourceProcess:zero.sourceProcess,component:zero.component}).knownWeight_N,0);
  }
});
