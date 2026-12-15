import assert from 'node:assert/strict';
import test from 'node:test';
import {bm3BendEndEvidence,bm3RestraintEvidence,identifyBm3,verifyReviewedBendEnd} from '../scripts/bm3-accdb-projection.mjs';
import {uxmlProcessProperties} from '../src/core/geometry/adapters/uxmlProcess.js';
import {bm3CaseNumbers,bm3CaseSif,bm3NativeEquilibriumLimit,bm3SolvedBendFactors,prepareBm3NativeCase} from '../src/3d-analysis/solvers/bm3NativeCase.js';
import {elbowArcs} from '../src/3d-analysis/solvers/pcdArcs.js';
import {runTaskInline} from '../src/3d-analysis/run/tasks.js';

const units={length:.001,translationalStiffness:100,force:1};
const sentinel=v=>v===-1.0101;
const raw={XCOSINE:0,YCOSINE:0,ZCOSINE:1,GAP:-1.0101,FRIC_COEF:-1.0101,STIFFNESS:-1.0101,CNODE:-1.0101};
test('BM3 +Z becomes a negative project-Y contact, not a two-way guide',()=>{
 const a=bm3RestraintEvidence('+Z',raw,units,sentinel);
 assert.equal(a.direction,'Y');assert.equal(a.unilateral,true);assert.equal(a.unilateralSign,-1);
 assert.equal('gap' in a,false);
 assert.throws(()=>bm3RestraintEvidence('+Y',raw,units,sentinel),/disagree/);
 assert.throws(()=>bm3RestraintEvidence('+Z',{...raw,CNODE:40},units,sentinel),/Connected/);
});
test('BM3 flange counts follow the exact bend pointer, never a nearby flange or missing declaration',()=>{
 const element=(id,BEND_PTR,FLANGE_PTR=0)=>({accdbElementId:id,rawAttributes:{BEND_PTR,FLANGE_PTR}});
 const rows=[{BEND_PTR:9,TYPE:2},{BEND_PTR:7,TYPE:0},{BEND_PTR:8,TYPE:1},{BEND_PTR:11,TYPE:0},{BEND_PTR:11,TYPE:2},{BEND_PTR:12,TYPE:9}];
 const out=bm3BendEndEvidence({tables:{INPUT_BENDS:{rows}},sourceBundle:{elementRecords:[
  element('40',7,42),element('50',8),element('80',9),element('81',0,42),element('90',10),element('100',11),element('110',12),
 ]}});
 assert.deepEqual([...out],[
  ['BEND-40',{pointer:7,type:0,count:0}],['BEND-50',{pointer:8,type:1,count:1}],['BEND-80',{pointer:9,type:2,count:2}],
  ['BEND-90',{pointer:10,type:null,count:null,issue:'No matching INPUT_BENDS row'}],['BEND-100',{pointer:11,type:null,count:null,issue:'Duplicate INPUT_BENDS pointer'}],['BEND-110',{pointer:12,type:9,count:null}],
 ]);
});
test('two different elements cannot inherit one bend row; duplicate owner IDs are also ambiguous',()=>{
 const el=(accdbElementId,BEND_PTR)=>({accdbElementId,rawAttributes:{BEND_PTR}});
 const out=bm3BendEndEvidence({tables:{INPUT_BENDS:{rows:[{BEND_PTR:17,TYPE:1},{BEND_PTR:18,TYPE:0}]}},
  sourceBundle:{elementRecords:[el('12',17),el('13',17),el('20',18),el('20',19)]}});
 assert.equal(out.get('BEND-12').count,null);
 assert.match(out.get('BEND-13').issue,/shared/);
 assert.equal(out.get('BEND-20').count,null);
 assert.match(out.get('BEND-20').issue,/identity/);
});
test('reviewed replay refuses contradicted end data and never re-corrects explicit K',()=>{
 const v={ends:{count:0},sourceNode:170,reportRows:[{node:170,flangedEnds:0}],declaredK:2.123,compiledK:2.123};
 assert.doesNotThrow(()=>verifyReviewedBendEnd(v));
 assert.throws(()=>verifyReviewedBendEnd({...v,compiledK:2.11}),/preserve/);
 assert.throws(()=>verifyReviewedBendEnd({...v,declaredK:-1}),/invalid explicit/);
 assert.throws(()=>verifyReviewedBendEnd({...v,ends:{count:null}}),/No explicit/);
 assert.throws(()=>verifyReviewedBendEnd({...v,reportRows:[{node:170,flangedEnds:1}]}),/disagree/);
 assert.throws(()=>verifyReviewedBendEnd({...v,reportRows:[...v.reportRows,...v.reportRows]}),/ambiguous/);
 assert.throws(()=>verifyReviewedBendEnd({...v,ends:{count:1},reportRows:[]}),/override plus flange/);
 assert.throws(()=>verifyReviewedBendEnd({...v,ends:{count:2},reportRows:[],declaredK:null}),/not verified/);
 assert.doesNotThrow(()=>verifyReviewedBendEnd({...v,ends:{count:1},reportRows:[{node:170,flangedEnds:1}],declaredK:null}));
});
test('source process values keep P1, P2 and T2 distinct without inheriting missing slots',()=>{
 const attrs={'PRESSURE-1':'1000 KPA','PRESSURE-2':'3000 KPA','TEMPERATURE-1':'350 C','TEMPERATURE-2':'450 C'};
 const result=uxmlProcessProperties({id:'E1',type:'PIPE',rawAttributes:attrs},true);
 assert.deepEqual(result.properties.sourceProcess,{format:'UXML',sourceComponentId:'E1',caseIndex:1,temperature_C:350,temperature2_C:450,pressure_MPa:1,pressure2_MPa:3});
 assert.equal(uxmlProcessProperties({id:'E1',rawAttributes:{'TEMPERATURE-2':'-400 C'}},true).bad.length,1);
 assert.equal(identifyBm3(new Uint8Array(2908160)),null);
});
test('reviewed tangent can preserve a positive remnant, never overlap',()=>{
 const p={od_mm:114.3,wall_mm:6,material:'A106 Grade B'};
 const a=(id,x,y)=>({id,x,y,z:0,meta:{}}),m=(id,startNodeId,endNodeId)=>({id,startNodeId,endNodeId,type:'PIPE',meta:{pipe:p,massKg:1}});
 const sourceElbows=new Map([['B',[{sourceId:'BEND-1',corner:[0,0,0],tangents:[[-152.4,0,0],[0,152.4,0]],pipe:p,process:{format:'UXML',temperature_C:350,pressure_MPa:.2,metalDensity_kg_m3:7800,fluidDensity_kg_m3:0,insulation_mm:0}}]]]);
 const g=x=>({nodes:[a('A',x,0),a('B',0,0),a('C',0,400)],segments:[m('E1','A','B'),m('E2','B','C')]});
 assert.equal(elbowArcs(g(-152.4004),{sourceElbows,installationF:70}).corners.size,0);
 const fine=elbowArcs(g(-152.4004),{sourceElbows,installationF:70,preserveVerifiedSubMillimetreSpans:true});
 assert.equal(fine.corners.size,1);assert.equal(fine.geometry.segments.length,3);
 assert.equal(elbowArcs(g(-152.3996),{sourceElbows,installationF:70,preserveVerifiedSubMillimetreSpans:true}).corners.size,0);
});
test('BM3 bend report uses solved chord factors and never substitutes the geometry estimate',()=>{
 const geometry={segments:[{id:'arc1',meta:{elbow:{sourceElbowId:'BEND-4',corner:'N:50',k:8.12555},pressure:{internalMPa:3}}}]};
 const a={flexibilityInPlane:7.96098,flexibilityOutOfPlane:7.96098,sifInPlane:2.60508,sifOutOfPlane:2.17090};
 const frame={results:{elementResults:{c1:{sourceMemberId:'arc1',bendFactors:a},c2:{sourceMemberId:'arc1',bendFactors:{...a,sifOutOfPlane:2.0}}}}};
 assert.deepEqual(bm3SolvedBendFactors(geometry,frame),[{owner:'BEND-4',node:'50',pressureMPa:3,geometryK:8.12555,
  flangedEnds:null,caseSif:null,chordCount:2,flexibilityInPlane:7.96098,flexibilityOutOfPlane:7.96098,sifInPlane:2.60508,sifOutOfPlane:null}]);
 assert.equal(bm3SolvedBendFactors(geometry,{})[0].flexibilityInPlane,null);
});
test('BM3 case SIF separates pressure basis and the sustained factor from stiffness',()=>{
 const appendix='B31_3_2018_APPENDIX_D',b31j='B31_3_2022_B31J_2017';
 const basis={p1:{pressureMPa:1,inPlane:2.5419808620401927,outOfPlane:1.2},
  maximum:{pressureMPa:3,inPlane:2.424521987578633,outOfPlane:1.1},maximumSlot:2};
 assert.deepEqual(bm3CaseSif(appendix,'OPE',basis),{category:'Operating',pressureBasis:'Highest declared',
  slot:2,pressureMPa:3,multiplier:1,inPlane:2.424521987578633,outOfPlane:1.1});
 assert.equal(bm3CaseSif(appendix,'THERMAL_SUS_LABEL',basis).inPlane,1.9064856465301445);
 assert.equal(bm3CaseSif(appendix,'SUS',basis).outOfPlane,1);
 assert.equal(bm3CaseSif(b31j,'SUS',basis).multiplier,1);
 assert.equal(bm3CaseSif(b31j,'OPE',basis).pressureMPa,1);
 assert.equal(bm3CaseSif('OTHER','SUS',basis),null);
 assert.equal(bm3CaseSif(b31j,'SUS',null),null);
});
test('native benchmark worker rejects unbound selections without running a substitute',async()=>{
 assert.deepEqual(bm3CaseNumbers('1001-P'),[6,4,5]);
 assert.deepEqual(bm3CaseNumbers('RELIEF-FLANGED'),[4,3,6,7]);
 assert.equal(bm3NativeEquilibriumLimit({results:{totalMassKg:1000}}),.01);
 assert.throws(()=>prepareBm3NativeCase({}, {name:'1001-P'},6,'bad'),/Unknown BM3/);
 await assert.rejects(runTaskInline('bm3-accdb-source-case',{payload:'',project:{name:'1001-P'},caseNumber:6}),/empty/);
});

test('Explicit PMax stiffness is independent of case number, filename and load pressure', async()=>{
 const {bm3ElbowStiffness}=await import('../src/3d-analysis/solvers/bm3ElbowStiffness.js');
 const project={name:'1001-P',edition:'B31_3_2018_APPENDIX_D'};
 const bend={k:7.960976535364531, flangedEnds:{count:0}, elbowPressureInputs:{slotsMPa:[1,3,...Array(7).fill(null)],hydroMPa:1.5},recordedElbowStiffness:{pressureMPa:1,modulusMPa:202701.25},
  rigidity:{EIy_Nmm2:1.7e12,EIz_Nmm2:1.7e12,EA_N:2e7,GJ_Nmm2:3e12}};
 const member={E_MPa:202701.25};
 const base={project,bend,member,settings:{pressure:'PMAX',modulus:'EC'}};
 const run=(caseNumber,p,options={})=>bm3ElbowStiffness({...base,caseNumber,
   meta:{pipe:{od_mm:273.0499878,wall_mm:9.2709999},elbow:{radius_mm:381},pressure:{internalMPa:p}},...options});
 const a=run(4,1),b=run(101,3,{project:{...project,name:'Renamed import'}}),sus=run(6,1,{settings:{pressure:'P1',modulus:'EC'}});
 assert.deepEqual(a,b);
 assert.equal(a.receipt.slot,2);assert.equal(a.receipt.pressureMPa,3);
 assert.ok(Math.abs(a.bend.k-7.65104952)<1e-7);
 assert.equal(a.bend.rigidity.GJ_Nmm2,bend.rigidity.GJ_Nmm2);
 assert.equal(a.bend.rigidity.EA_N,bend.rigidity.EA_N);
 assert.ok(a.bend.rigidity.EIy_Nmm2>bend.rigidity.EIy_Nmm2);
 assert.deepEqual(sus.bend,bend);assert.equal(sus.receipt.pressureBasis,'P1');
 assert.deepEqual(run(5,3,{settings:undefined}),{bend});
 const missingFlange={...bend,flangedEnds:null};
 const older=run(4,1,{bend:missingFlange});
 assert.equal(older.bend,missingFlange);
 assert.equal(older.receipt.pressureBasis,'PMAX');
 assert.equal(older.receipt.modulusBasis,'EC');
 assert.equal(older.receipt.pressureMPa,undefined);
 assert.equal(older.receipt.reasonCode,'MISSING_FLANGE_CLASSIFICATION');
 assert.equal(run(5,3,{project:{...project,edition:'B31_3_2022_B31J_2017'}}).receipt.reasonCode,'UNSUPPORTED_EDITION');
 assert.equal(run(5,3,{bend:{...bend,recordedElbowStiffness:null}}).receipt.reasonCode,'MISSING_RECORDED_BASIS');
 assert.equal(run(5,3,{bend:{...bend,elbowPressureInputs:{slotsMPa:[1,3]}}}).receipt.reasonCode,'INCOMPLETE_PRESSURE_SLOTS');
 assert.equal(run(5,3,{bend:{...bend,declaredK:2}}).receipt.reasonCode,'SOURCE_K_OVERRIDE');
 assert.equal(run(5,3,{settings:{pressure:'SOURCE_1001P'}}).receipt.retained,true);
 assert.equal(run(5,3,{settings:{pressure:'P9',modulus:'EC'}}).receipt.retained,true);
 assert.equal(run(5,3,{settings:{pressure:'P2',modulus:'EH1'}}).receipt.retained,true);
 assert.equal(run(5,3,{settings:{pressure:'HYDRO',modulus:'EC'}}).receipt.pressureMPa,1.5);
 assert.equal(run(5,3,{settings:{pressure:'OFF',modulus:'EH1'}}).receipt.pressureMPa,0);
 assert.equal(run(5,3,{bend:{...bend,flangedEnds:{count:1}}}).receipt.reasonCode,'FLANGED_BEND');
 const hot=run(5,3,{bend:{...bend,elbowHotModuliMPa:[188599.424]},settings:{pressure:'P2',modulus:'EH1'}});
 assert.equal(hot.receipt.modulusMPa,188599.424);assert.ok(hot.bend.k<a.bend.k);
});

test('reviewed settings round-trip independently and keep explicit zero',async()=>{
 const {buildCalc3DProject,parseCalc3DProject}=await import('../src/3d-analysis/project/calc3DProject.js');
 const {bm3WhatIf}=await import('../src/3d-analysis/model/bm3ReviewSettings.js');
 const digest='e'.repeat(64);
 const profile={digest,elbows:{mode:'CUSTOM',overrides:{4:{pressure:'PMAX',modulus:'EC'},6:{pressure:'P1',modulus:'EH1'}}},
  mechanics:{ambientC:28,bourdon:'TRANSLATION_AND_ROTATION',tangentialStiffnessNPerMm:175000,frictionMultipliers:{4:0,6:.5}}};
 const doc=buildCalc3DProject({bm3ReviewProfile:profile});
 const saved=parseCalc3DProject(JSON.stringify(doc));
 assert.equal(saved.bm3ReviewProfile.digest,digest);
 assert.deepEqual(saved.bm3ReviewProfile.elbows.overrides,profile.elbows.overrides);
 assert.deepEqual(saved.bm3ReviewProfile.mechanics,profile.mechanics);
 assert.equal(parseCalc3DProject({...doc,bm3ReviewProfile:{...profile,digest:'unbound'}}).bm3ReviewProfile,null);
 assert.equal(bm3WhatIf(null,{frictionMultipliers:{4:0}},4),true);
 assert.equal(bm3WhatIf(null,{frictionMultipliers:{4:0}},6),false);
 assert.equal(bm3WhatIf({pressure:'RECORDED'},null,4),false);
 assert.equal(bm3WhatIf({pressure:'PMAX'},null,4),true);
});

test('reviewed friction changes the selected case only and never creates friction where absent',async()=>{
 const {bm3ContactSettings}=await import('../src/3d-analysis/solvers/bm3NativeCase.js');
 const source=Object.freeze([
  Object.freeze({nodeId:'A',axis:'z',sign:1,gapMm:0,frictionCoefficient:.3}),
  Object.freeze({nodeId:'B',axis:'x',sign:-1,gapMm:4,frictionCoefficient:0}),
 ]);
 const options={frictionMultipliers:{4:0,5:.5},tangentialStiffnessNPerMm:175000};
 assert.deepEqual(bm3ContactSettings(source,4,options),{contacts:[{...source[0],frictionCoefficient:0},source[1]],tangentialStiffnessNPerMm:175000});
 assert.deepEqual(bm3ContactSettings(source,5,options).contacts,[{...source[0],frictionCoefficient:.15},source[1]]);
 assert.equal(bm3ContactSettings(source,6,options).contacts,source);
 assert.deepEqual(bm3ContactSettings(source,4),{contacts:source});
});

test('Explicit K preserves the source and both non-bending rigidities',async()=>{
 const {bm3ExplicitBendK}=await import('../src/3d-analysis/solvers/bm3ElbowStiffness.js');
 const bend={owner:'BEND-4',k:8,rigidity:{EIy_Nmm2:1200,EIz_Nmm2:900,EA_N:20,GJ_Nmm2:30}};
 const applied=bm3ExplicitBendK(bend,4);
 assert.deepEqual(applied.bend.rigidity,{EIy_Nmm2:2400,EIz_Nmm2:1800,EA_N:20,GJ_Nmm2:30});
 assert.equal(applied.receipt.recordedK,8);
 assert.equal(applied.bend.k,4);
 assert.equal(bend.rigidity.EIy_Nmm2,1200);
 for(const value of [0,.5,Infinity,'4',NaN])assert.throws(()=>bm3ExplicitBendK(bend,value));
 assert.throws(()=>bm3ExplicitBendK({...bend,rigidity:{}},4),/source bending rigidity/i);
});
test('Explicit bend edits survive digest-bound project normalization without leaking to other cases',async()=>{
 const {normalizeBm3ReviewProfile,bm3WhatIf}=await import('../src/3d-analysis/model/bm3ReviewSettings.js');
 const wanted={'6':{'BEND-4':{k:1,sustainedInPlane:2.5},'BEND-5':{sustainedOutOfPlane:1.1}}};
 const raw={digest:'a'.repeat(64),mechanics:{bendFactors:{...wanted,'5':{'BEND-4':{k:'10',sustainedInPlane:-4}}}}};
 const profile=normalizeBm3ReviewProfile(JSON.parse(JSON.stringify(raw)));
 assert.deepEqual(profile.mechanics.bendFactors,wanted);
 assert.equal(bm3WhatIf(null,profile.mechanics,6),true);
 assert.equal(bm3WhatIf(null,profile.mechanics,5),false);
 assert.equal(normalizeBm3ReviewProfile({...raw,digest:'other'}),null);
});

test('Reviewed reprojection scopes one flange removal to its exact original pointer',async()=>{
 const {bm3ProjectionChoice}=await import('../scripts/bm3-accdb-projection.mjs');
 const source={sourceReplay:true,edition:'B31_3_2022_B31J_2017',smooth90:true}, edition='B31_3_2018_APPENDIX_D';
 const ends=new Map([['BEND-20',{count:1,pointer:13}],['BEND-21',{count:0,pointer:14}]]);
 const unflanged={owner:'BEND-20',pointer:13};
 assert.equal(bm3ProjectionChoice(source,ends,{unflanged}).model,source);
 assert.deepEqual(bm3ProjectionChoice(source,ends,{edition,unflanged}).model,{...source,edition,smooth90:false});
 assert.equal(source.edition,'B31_3_2022_B31J_2017');
 assert.throws(()=>bm3ProjectionChoice(source,ends,{edition}),/unflanged/);
 assert.throws(()=>bm3ProjectionChoice(source,ends,{unflanged:{...unflanged,pointer:14}}),/exact/);
 assert.throws(()=>bm3ProjectionChoice(source,ends,{flangeCount:2}),/reviewed source/);
 assert.throws(()=>bm3ProjectionChoice({...source,sourceReplay:false},ends,{unflanged}),/reviewed source/);
 assert.throws(()=>bm3ProjectionChoice(source,new Map([...ends,['BEND-30',{count:2,pointer:22}]]),{edition,unflanged}),/unflanged/);
});

test('Reprojection cannot substitute source bytes, restraints or a second bend in a local flange experiment',async()=>{
 const {acceptBm3Reprojection}=await import('../src/3d-analysis/model/bm3ReviewedProjection.js');
 const before={owner:'BEND-20',k:3.4,flangedEnds:{count:1,pointer:13}}, neighbor={owner:'BEND-21',k:4};
 const source={expectedDigest:'model',uxmlSha256:'route',payload:'original-uxml',reference:[{id:'benchmark'}],project:{
  edition:'B31_3_2022_B31J_2017',sustainedReplay:{caseNumber:2,reportSha256:'report'},jobProfileSha256:'profile',
  mechanicalInputs:{members:[{id:'E20'}],boundaries:[{id:'ANC'}],bends:[before,neighbor]}}};
 const request={unflanged:{owner:'BEND-20',pointer:13}};
 const project={...source.project,sourceEdition:source.project.edition,projectionOverride:request,mechanicalInputs:{
  ...source.project.mechanicalInputs,bends:[{...before,k:4.1,flangedEnds:{count:0,sourceCount:1,pointer:13}},neighbor]}};
 const res={payload:source.payload,conversion:{accdbSha256:'model',uxmlSha256:'route',project}};
 assert.deepEqual(acceptBm3Reprojection(source,res,request).reference,[]);
 assert.equal(source.project.mechanicalInputs.bends[0].k,3.4);
 assert.throws(()=>acceptBm3Reprojection(source,{...res,payload:'other'},request),/original/);
 for(const [patch,reason] of [[{boundaries:[]},/boundary/],[{bends:[project.mechanicalInputs.bends[0],{...neighbor,k:9}]},/outside/]]){
  assert.throws(()=>acceptBm3Reprojection(source,{...res,conversion:{...res.conversion,project:{...project,mechanicalInputs:{...project.mechanicalInputs,...patch}}}},request),reason);
 }
});
