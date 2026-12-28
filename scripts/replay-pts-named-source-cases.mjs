// Original ISO Draw source AUTO named-case replay, separate explicit Sample
// Loop mock from the prior frozen all-input-complete mechanical control.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';
const source=path.resolve(process.argv[2]),pin='622edddc88d560f0228f4f19c3757c55ec352f67';
assert.equal(execFileSync('git',['-C',source,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),pin);
const load=p=>import(pathToFileURL(path.join(source,p))),{fromIsoUxmlXml,toIsoUxmlXml}=await load('src/iso3d/isoUxmlCodec.js'),{runIsoSolver}=await load('src/iso3d/isoSolverCompiler.js'),{editIsoCaseInputs}=await load('src/iso3d/isoCaseInputs.js');
const folder='tests/fixtures/uxml/pts-sample-loop/',original=fs.readFileSync(folder+'reviewed-complete-mock.uxml','utf8'),hash=x=>createHash('sha256').update(x).digest('hex');
let doc=fromIsoUxmlXml(original);
const edit=editIsoCaseInputs(doc,'OPE2',{enabled:true,tOperate:250,tInstall:70,internalMPa:1.2,externalMPa:0,fluidDensityKgM3:800,insulationMm:10,insulationDensityKgM3:130,axialBasis:'CLOSED_END_EXTENSION',memberOverrides:{S4:{tOperate:300,fluidDensityKgM3:900,internalMPa:1.4}},nodeOverrides:{N5:{loads:{y:250,mz:1000}}}});assert.ok(edit.ok,edit.error);doc=edit.doc;
const range=editIsoCaseInputs(doc,'operatingRange',true);assert.ok(range.ok);doc=range.doc;
doc.caseInputs.hydrotest={fluidDensityKgM3:1050,internalMPa:2.0,memberPressuresMPa:{S4:2.2}};
const xml=toIsoUxmlXml(doc),reopened=fromIsoUxmlXml(xml),result=runIsoSolver(reopened,'AUTO');
assert.deepEqual(reopened.caseInputs,doc.caseInputs);const r=result.raw.results,expected={sourcePin:pin,nativeSha256:hash(xml),status:result.status,cases:{},ranges:{}};
for(const [id,c] of Object.entries(r.cases)){const f=c.frame.results;expected.cases[id]={caseStatus:c.status,frameStatus:c.frame.status,massKg:f.totalMassKg,nodes:Object.fromEntries(doc.nodes.map(n=>[n.id,[f.nodeResults[n.id].reaction,f.nodeResults[n.id].displacement]])),members:Object.fromEntries(Object.entries(f.elementResults).map(([id,e])=>[id,[e.sourceMemberId,e.localEndForces,e.nominalMaxEquivalentStressMPa,e.intensifiedMaxEquivalentStressMPa,e.thermalStrain,e.pressureStrain]])),ownerMass:f.massProperties.rows.map(m=>[m.id,m.knownDryKg,m.fluidKg,m.insulationKg,m.knownMassKg])};console.log(id,c.status,c.frame.status,f.totalMassKg,f.nodeResults.N5.displacement);}
for(const [id,x] of Object.entries(r.ranges))expected.ranges[id]={from:x.from,to:x.to,status:x.status,members:Object.fromEntries(Object.entries(x.members).map(([id,v])=>[id,v.stressMPa]))};
assert.deepEqual(Object.keys(expected.cases),['SUS','OPE1','OPE2','SUS2','HYD']);assert.deepEqual(Object.keys(expected.ranges),['EXP','EXP2','EXP12']);
const json=JSON.stringify(expected,null,2)+'\n';
if(process.argv.includes('--write')){fs.writeFileSync(folder+'named-case-mock.uxml',xml);fs.writeFileSync(folder+'named-case-mock-oracle.json',json);}else{assert.equal(xml,fs.readFileSync(folder+'named-case-mock.uxml','utf8'));assert.equal(json,fs.readFileSync(folder+'named-case-mock-oracle.json','utf8'));}
console.log('Original source named-case project',hash(xml),Object.keys(expected.ranges));
