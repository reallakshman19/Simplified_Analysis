// Original source application authoring, export, reopen and actual AUTO replay.
// Explicit mock engineering inputs qualify a general bounded source route,
// not a fixed sample or user-held WT02.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';
const source=path.resolve(process.argv[2]),pin='622edddc88d560f0228f4f19c3757c55ec352f67';assert.equal(execFileSync('git',['-C',source,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),pin);
const load=p=>import(pathToFileURL(path.join(source,p))),{createEmptyIsoDoc,extricateRouteFromNode}=await load('src/iso3d/isoRouteModel.js'),{autoCarveCornerElbow}=await load('src/iso3d/isoAutoFitting.js'),{applyNodeSupport}=await load('src/iso3d/isoSupportModel.js'),{editIsoCaseInputs}=await load('src/iso3d/isoCaseInputs.js'),{fromIsoUxmlXml,toIsoUxmlXml}=await load('src/iso3d/isoUxmlCodec.js'),{runIsoSolver}=await load('src/iso3d/isoSolverCompiler.js');
const hash=x=>createHash('sha256').update(x).digest('hex');
const {reviewedCornerDoc}=await load('tests/iso-fitting-review-fixture.mjs');let d=reviewedCornerDoc(),D=219.1,t=8.18;const far='N3';
const ninety=process.argv.includes('--90');if(ninety)d.nodes.find(n=>n.id==='N3').x=0;
const fit=autoCarveCornerElbow(d,'N2',{radiusMm:300,ownerSegmentId:'S1'});assert.ok(fit.ok,fit.reason);d=fit.doc;
const a=applyNodeSupport(d,'N1',{preset:'ANCHOR',tangentAxis:'X'});assert.ok(a.ok);d=a.doc;
for(const [i,s] of d.segments.entries()){
 const m=s.meta; s.material='Carbon Steel';Object.assign(m,{od_mm:D,wall_mm:t,pipe:{od_mm:D,wall_mm:t}});Object.assign(m,{tInstall:68+i,tOperate:210+i*8,internalMPa:1.1+i*.05,externalMPa:0,axialBasis:'CLOSED_END_EXTENSION',fluidDensityKgM3:700+i*15,insulationMm:8+i,insulationDensityKgM3:125+i*2});
 if(i%2)m.densityKgM3=7820+i;else m.massKgPerM=28+i*.3;
 if(s.type==='ELBOW'){m.bendFactorMethod='B31J2017_WELDING_BEND';m.bendPressureCorrection=ninety?'NO':'YES';m.bendFlexibilityOption='STANDARD_165';}
}
const p=editIsoCaseInputs(d,'OPE2',{enabled:true,tOperate:290,tInstall:65,internalMPa:1.9,externalMPa:0,fluidDensityKgM3:850,insulationMm:18,insulationDensityKgM3:140,axialBasis:'CLOSED_END_EXTENSION',memberOverrides:{[d.segments[0].id]:{tOperate:320,fluidDensityKgM3:920,internalMPa:2.1}},nodeOverrides:{[far]:{loads:{z:600,mx:2000}}}});assert.ok(p.ok,p.error);d=p.doc;
const range=editIsoCaseInputs(d,'operatingRange',true);assert.ok(range.ok);d=range.doc;d.caseInputs.hydrotest={fluidDensityKgM3:1020,internalMPa:2.4,memberPressuresMPa:{[d.segments[0].id]:2.6}};
const xml=toIsoUxmlXml(d),reopened=fromIsoUxmlXml(xml),sourceOut=runIsoSolver(reopened,'AUTO'),r=sourceOut.raw?.results;
assert.ok(r?.cases,JSON.stringify(sourceOut.warnings));const expected={sourcePin:pin,nativeSha256:hash(xml),geometry:{nodes:d.nodes.length,members:d.segments.length,arcs:d.segments.filter(s=>s.meta.arc).length},status:sourceOut.status,cases:{},ranges:{}};
for(const [id,c] of Object.entries(r.cases)){const f=c.frame.results;assert.equal(c.status,'CALCULATED');assert.equal(c.frame.status,'CALCULATED');expected.cases[id]={caseStatus:c.status,frameStatus:c.frame.status,massKg:f.totalMassKg,nodes:Object.fromEntries(d.nodes.map(n=>[n.id,[f.nodeResults[n.id].reaction,f.nodeResults[n.id].displacement]])),members:Object.fromEntries(Object.entries(f.elementResults).map(([id,e])=>[id,[e.sourceMemberId,e.localEndForces,e.nominalMaxEquivalentStressMPa,e.intensifiedMaxEquivalentStressMPa,e.thermalStrain,e.pressureStrain]])),factors:Object.fromEntries(Object.entries(f.elementResults).filter(([_,v])=>v.bendFactors).map(([id,v])=>[id,{sourceMemberId:v.sourceMemberId,factors:v.bendFactors,k:v.appliedFlexibility,sif:v.sectionRecovery.bendingFactors}])),ownerMass:f.massProperties.rows.map(m=>[m.id,m.knownDryKg,m.fluidKg,m.insulationKg,m.knownMassKg])};console.log(id,c.status,c.frame.status,f.totalMassKg,f.nodeResults[far].displacement);}
for(const [id,x] of Object.entries(r.ranges))expected.ranges[id]={from:x.from,to:x.to,status:x.status,members:Object.fromEntries(Object.entries(x.members).map(([id,v])=>[id,v.stressMPa]))};
assert.deepEqual(Object.keys(expected.cases),['SUS','OPE1','OPE2','SUS2','HYD']);assert.deepEqual(Object.keys(expected.ranges),['EXP','EXP2','EXP12']);
const folder=ninety?'tests/fixtures/uxml/pts-reviewed-source-90-welding-bend/':'tests/fixtures/uxml/pts-reviewed-source-45-bend/',json=JSON.stringify(expected,null,2)+'\n';
if(process.argv.includes('--write')){fs.writeFileSync(folder+'source-project.uxml',xml);fs.writeFileSync(folder+'source-oracle.json',json);}else{assert.equal(xml,fs.readFileSync(folder+'source-project.uxml','utf8'));assert.equal(json,fs.readFileSync(folder+'source-oracle.json','utf8'));}
console.log('Source authored distinct route',expected.geometry,hash(xml));
