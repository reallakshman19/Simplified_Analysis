import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {materializeReview,hashRecord} from './materialize.mjs';
import {replaySealed} from './replay-sealed.mjs';
const D=114.3,t=6.02,L=2000,E=200000,nu=.3,G=E/(2*(1+nu)),id=D-2*t;
const A=Math.PI*(D**2-id**2)/4,I=Math.PI*(D**4-id**4)/64,J=2*I,F=1000;
const near=(x,y,tol=1e-8)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<=tol*Math.max(1,Math.abs(y)),x+' vs '+y);
const props={pipe:{od_mm:D,wall_mm:t},modulusMPa:E,shearModulusMPa:G,poisson:nu,explicitModulusOverride:true,thermalStrain:0,explicitStrainOverride:true,densityKgM3:7850,fluidDensityKgM3:0,insulationMm:0,insulationDensityKgM3:0};
const beam=meta=>({unit:'mm',nodes:[{id:'A',x:0,y:0,z:0,restraint:'ANCHOR'},{id:'B',x:L,y:0,z:0,restraint:'FREE'}],segments:[{id:'P',type:'PIPE',startNodeId:'A',endNodeId:'B',diameter:D,thickness:t,material:'Carbon Steel',meta:{...props,...meta}}]});
const config={accelerationMmS2:[0,0,0],thermalEnabled:false,pressureMPa:0,linearSolver:'sparse',nodeOverrides:{B:{loads:{z:-F}}}};
const solve=(engine,geometry,settings)=>engine.runSolver('spatial-frame-3d',{geometry,settings});
const ok=r=>assert.ok(r.status!=='UNDEFINED'&&r.results?.contactConverged,JSON.stringify(r.warnings));
const rigidity={EA_N:E*A,GJ_Nmm2:G*J,EIy_Nmm2:E*I,EIz_Nmm2:E*I,GAy_N:G*A/2,GAz_N:G*A/2};
const arc=({count=6,rig=rigidity}={})=>({unit:'mm',nodes:[{id:'A',x:1000,y:0,z:0,restraint:'ANCHOR'},{id:'B',x:0,y:1000,z:0,restraint:'FREE'}],segments:[{id:'Q',type:'ELBOW',startNodeId:'A',endNodeId:'B',diameter:D,thickness:t,material:'Carbon Steel',meta:{...props,arc:{centerMm:[0,0,0],normal:[0,0,1],sweepRad:Math.PI/2},elbow:{sourceElbowId:'SYNTHETIC-BEND'},sourceArcDiscretization:{chordCount:count,rigidity:rig}}}]});
const tee=(end='START',extra={})=>({sourceTeeEnd:{nodeId:end==='START'?'A':'B',branchId:'P',end,offsetMm:[end==='START'?100:-100,0,0],referenceY:[0,1,0],spring_NmmPerRad:null,rotationalSprings_NmmPerRad:{},runFreeThermalStrain:0,...extra}});
let normal,pilot;
before(async()=>{normal=await materializeReview({patched:false});pilot=await materializeReview();});
after(async()=>{await normal?.cleanup();await pilot?.cleanup();});
test('frozen baseline and review closure have 137 and 138 modules; exactly nine source files change',()=>{
 assert.equal(Object.keys(pilot.manifest.baseline.files).length,137);
 assert.equal(Object.keys(pilot.manifest.review.files).length,138);
 assert.equal(pilot.manifest.review.changedSourceModules.length,9);
 assert.equal(pilot.manifest.productionIntegration,false);
});
test('ordinary flag-off cantilever has identical numerical output and closure is isolated',()=>{
 const input=beam({}),beforeHash=hashRecord(input);
 const a=solve(normal.engine,input,config),b=solve(pilot.engine,input,config);ok(a);ok(b);
 near(a.results.nodeResults.B.displacement[2],-F*L**3/(3*E*I));
 near(b.results.nodeResults.B.displacement[2],a.results.nodeResults.B.displacement[2]);
 near(b.results.nodeResults.A.reaction[2],F);near(a.results.nodeResults.A.reaction[4],-F*L);
 assert.equal(hashRecord(input),beforeHash);
});
test('opt-in straight shear stiffness matches a closed-form Timoshenko cantilever, no flag means unchanged',()=>{
 const g=beam({sourceStraightPipeShear:true});
 const before=solve(pilot.engine,g,config),after=solve(pilot.engine,g,{...config,reviewedSourceMechanics:true});ok(before);ok(after);
 near(before.results.nodeResults.B.displacement[2],-F*L**3/(3*E*I));
 near(after.results.nodeResults.B.displacement[2],-F*(L**3/(3*E*I)+L/(G*A/2)));
 near(after.results.nodeResults.A.reaction[2],F);near(after.results.nodeResults.A.reaction[4],-F*L);
});
test('explicit arc subdivision, invalid chord count and invalid source rigidity',()=>{
 const r=solve(pilot.engine,arc(),{...config,reviewedSourceMechanics:true});ok(r);
 assert.equal(r.results.componentMesh.Q.children.length,6);
 assert.ok(r.results.componentMesh.Q.stations.every(v=>v.endMm>v.startMm));
 assert.equal(solve(pilot.engine,arc({count:1}),{...config,reviewedSourceMechanics:true}).status,'UNDEFINED');
 assert.equal(solve(pilot.engine,arc({rig:{...rigidity,GAy_N:-1}}),{...config,reviewedSourceMechanics:true}).status,'UNDEFINED');

 for(const [label,remove] of [
  ['chord count',meta=>delete meta.sourceArcDiscretization.chordCount],
  ['rigidity',meta=>delete meta.sourceArcDiscretization.rigidity],
  ['elbow owner',meta=>delete meta.elbow.sourceElbowId],
  ['circular geometry',meta=>delete meta.arc],
 ]){
  const input=arc();
  remove(input.segments[0].meta);
  assert.equal(solve(pilot.engine,input,{...config,reviewedSourceMechanics:true}).status,'UNDEFINED',label);
 }
});
test('tee offset: independent elastic length, root equilibrium, source force receipt, offset no stress',()=>{
 const g=beam(tee()),r=solve(pilot.engine,g,{...config,reviewedSourceMechanics:true,reviewedSourceTeeEnds:true});ok(r);
 const e=r.results.elementResults.P;assert.equal(e.elasticLengthMm,L-100);assert.equal(e.lengthMm,L);assert.equal(e.sourceTeeEnd.nodeId,'A');
 near(r.results.nodeResults.B.displacement[2],-F*(L-100)**3/(3*E*I));near(r.results.nodeResults.A.reaction[2],F);near(r.results.nodeResults.A.reaction[4],-F*L);
 assert.equal(e.elasticEndForces.length,12);assert.equal(e.sourceTeeOffsetSignedMm,100);
 assert.ok(r.results.componentResults.P.stationCoverage?.some(v=>v.status==='RIGID_NO_SECTION_STRESS'&&v.startMm===0&&v.endMm===100));

 const elasticLength=L-100,springRate=3e7;
 const sprung=beam(tee('START',{rotationalSprings_NmmPerRad:{RY:springRate}}));
 const withSpring=solve(pilot.engine,sprung,{...config,reviewedSourceMechanics:true,reviewedSourceTeeEnds:true});
 ok(withSpring);
 near(withSpring.results.nodeResults.B.displacement[2],-F*(elasticLength**3/(3*E*I)+elasticLength**2/springRate));
 near(withSpring.results.nodeResults.A.reaction[4],-F*L);
});
test('invalid or conflicting reviewed tee mechanics are refused',()=>{
 const settings={...config,reviewedSourceMechanics:true,reviewedSourceTeeEnds:true};
 for(const extra of [{branchId:'INVALID'},{offsetMm:[L+1,0,0]},{runFreeThermalStrain:null}]){
  const r=solve(pilot.engine,beam(tee('START',extra)),settings);
  assert.equal(r.status,'UNDEFINED');
 }
 const conflicting=beam({...tee(),componentStiffness:{EIy_Nmm2:E*I/2}});
 assert.equal(solve(pilot.engine,conflicting,settings).status,'UNDEFINED','component stiffness override on a source tee');
});
test('sealed replay rejects unknown aliases and altered data; no arbitrary source run',async()=>{
 await assert.rejects(()=>replaySealed('NOT-SEALED',{}),/Unknown sealed/);
 await assert.rejects(()=>replaySealed('A-L2',{}),/not the frozen/);
});
test('sanitized evidence retains the actual numerical failures and private boundary',async()=>{
 const r=JSON.parse(await fs.readFile(new URL('evidence.json',import.meta.url),'utf8'));
 assert.equal(r.sealedCases.filter(c=>c.method==='piping-load-cases').length,12);
 assert.equal(r.sealedCases.filter(c=>c.method==='contact-history').length,10);
 assert.equal(r.totals.translations,510);assert.equal(r.totals.reactionVectorsPassed,138);
 assert.equal(r.totals.stressCompared+r.totals.stressProvisional+r.totals.stressReferenceFactorOnly+r.totals.stressNotApplicable,1006);
 assert.equal(r.totals.stressReferenceFactorOnly,51);assert.equal(r.totals.autoIncrements-r.totals.autoStrictPassed,45);
 assert.equal(r.release,'HOLD');
});
import {differentialFreeStrain} from './stations/material-strain-review.mjs';
test('source secant curve uses differential strain at actual ambient and rejects report inconsistency',()=>{
 const points=[[32,0],[212,.001],[392,.003]];
 const r=differentialFreeStrain(points,20,[100,200],[.0008,.0028]);near(r[0].strain,.0008,1e-12);near(r[1].strain,.0028,1e-12);
 assert.throws(()=>differentialFreeStrain(points,20,[100],[.0009]),/rounding mismatch/);
 assert.throws(()=>differentialFreeStrain(points,20,[400],[.002]),/outside source curve/);
});
test('opposite tee offset retains rigid arm equilibrium and the elastic range',()=>{
 const r=solve(pilot.engine,beam(tee('END')),{...config,reviewedSourceMechanics:true,reviewedSourceTeeEnds:true});ok(r);
 const e=r.results.elementResults.P,ell=L-100;assert.equal(e.elasticLengthMm,ell);assert.equal(e.sourceTeeOffsetSignedMm,-100);
 near(r.results.nodeResults.B.displacement[2],-F*(ell**3/3+100*ell**2+100**2*ell)/(E*I));
 near(r.results.nodeResults.A.reaction[2],F);near(r.results.nodeResults.A.reaction[4],-F*L);
 assert.ok(r.results.componentResults.P.stationCoverage.some(v=>v.status==='RIGID_NO_SECTION_STRESS'&&v.startMm===ell&&v.endMm===L));
});
test('reviewed pressure translation carries membrane but zero source-arc extension only in explicit translation mode',()=>{
 const g=arc();g.segments[0].meta.pressure={internalMPa:2,axialBasis:'CLOSED_END_EXTENSION'};
 const r=solve(pilot.engine,g,{...config,pressureMPa:2,reviewedSourceMechanics:true,reviewedSourceBourdonTranslation:true,bourdonMode:'TRANSLATION'});ok(r);
 const children=Object.values(r.results.elementResults);assert.equal(children.length,6);
 assert.ok(children.every(v=>v.pressure?.internalMPa===2&&v.pressure?.bendPressureResponse==='NO_AXIAL_STRAIN_ON_ARC'&&v.pressureStrain===0));
 const bad=solve(pilot.engine,g,{...config,pressureMPa:2,reviewedSourceMechanics:true,reviewedSourceBourdonTranslation:true,bourdonMode:'TRANSLATION_AND_ROTATION'});
 assert.equal(bad.status,'UNDEFINED');
});
test('condensed branch stage mechanical/thermal recombination matches fresh direct compilation',async()=>{
 const {pathToFileURL}=await import('node:url');const path=await import('node:path');
 const toModule=f=>import(pathToFileURL(path.join(pilot.temp,'src/iso3d/solvers/engine/frame',f)).href);
 const {branchEndGeometry,compileBranchEnd}=await toModule('branchEndCondition.js');
 const {localStiffness3d}=await toModule('stiffness3d.js');
 for(const end of ['START','END']){
  const g=branchEndGeometry(beam(tee(end,{rotationalSprings_NmmPerRad:{RY:2e6,RZ:4e6},runFreeThermalStrain:.001})).segments[0],[L,0,0]),K=localStiffness3d(g.length,E*A,E*I,G*J);
  const mechanical=Array.from({length:12},(_,i)=>2*i-7),full=mechanical.map((x,i)=>x+5-i);
  const whole=compileBranchEnd(g,K,mechanical,full,.001);
  for(const [m,t] of [[0,0],[.1,0],[.7,.2],[1,.5],[1,1]]){
   const mp=mechanical.map(x=>m*x),fp=mechanical.map((x,i)=>m*x+t*(full[i]-x));
   const direct=compileBranchEnd(g,K,mp,fp,.001*t);
   const predicted=whole.pm.map((x,i)=>m*x+t*(whole.pl[i]-x));
   direct.pl.forEach((v,i)=>near(v,predicted[i],1e-8));
  }
 }
});
