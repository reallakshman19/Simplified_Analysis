// Original source application authoring, export, reopen and actual AUTO replay.
// Explicit mock engineering inputs qualify a general bounded source route,
// not a fixed sample or user-held WT02.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';
const source=path.resolve(process.argv[2]),pin='622edddc88d560f0228f4f19c3757c55ec352f67';assert.equal(execFileSync('git',['-C',source,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),pin);
const load=p=>import(pathToFileURL(path.join(source,p))),{createEmptyIsoDoc,extricateRouteFromNode}=await load('src/iso3d/isoRouteModel.js'),{applyNodeSupport}=await load('src/iso3d/isoSupportModel.js'),{editIsoCaseInputs}=await load('src/iso3d/isoCaseInputs.js'),{fromIsoUxmlXml,toIsoUxmlXml}=await load('src/iso3d/isoUxmlCodec.js'),{runIsoSolver}=await load('src/iso3d/isoSolverCompiler.js');
const {isoBulkProcessGroups,planIsoBulkProcess}=await load('src/iso3d/isoBulkProcess.js');
const hash=x=>createHash('sha256').update(x).digest('hex');
let d=createEmptyIsoDoc(),D=168.3,t=7.11;
const route=[['+X',2200],['+X',2000],['+X',2000]];
for(const [i,[axis,lengthMm]] of route.entries()){
 d=extricateRouteFromNode(d,{axis,lengthMm,type:'PIPE'});const seg=d.segments.find(s=>s.id===d.selectedSegmentId);Object.assign(seg,{diameter:D,thickness:t,material:'Carbon Steel',meta:{od_mm:D,wall_mm:t,pipe:{od_mm:D,wall_mm:t},nps:'6'}});
}
const far=d.activeNodeId;for(const [id,props] of [['N1',{preset:'ANCHOR',tangentAxis:'X'}],['N2',{preset:'SPRING',stiffnessNPerMm:250,tangentAxis:'X'}],['N3',{preset:'REST_GUIDE',tangentAxis:'X',clearances:[{role:'rest',axis:'Z',neg:1,pos:'free'},{role:'guide',axis:'Y',neg:0.6,pos:0.8}]}]]){const r=applyNodeSupport(d,id,props);assert.ok(r.ok,r.error);d=r.doc;}
for(const [i,s] of d.segments.entries()){
 const m=s.meta; s.material=i%2?'A106-B':'Carbon Steel';Object.assign(m,{tInstall:68+i,tOperate:210+i*8,internalMPa:1.1+i*.05,externalMPa:0,axialBasis:'CLOSED_END_EXTENSION',fluidDensityKgM3:700+i*15,insulationMm:8+i,insulationDensityKgM3:125+i*2});
 if(i%2)m.densityKgM3=7820+i;else m.massKgPerM=28+i*.3;
 m.lineNo=i<2?'GROUP-A':'GROUP-B';m.schedule='40';
}
const p=editIsoCaseInputs(d,'OPE2',{enabled:true,tInstall:65,externalMPa:0,fluidDensityKgM3:850,insulationMm:18,insulationDensityKgM3:140,axialBasis:'CLOSED_END_EXTENSION',memberOverrides:{[d.segments[0].id]:{tOperate:320,fluidDensityKgM3:920,internalMPa:2.1}},nodeOverrides:{[far]:{loads:{y:1500,z:600,mx:2000}}}});assert.ok(p.ok,p.error);d=p.doc;
const range=editIsoCaseInputs(d,'operatingRange',true);assert.ok(range.ok);d=range.doc;d.caseInputs.hydrotest={fluidDensityKgM3:1020,internalMPa:2.4,memberPressuresMPa:{[d.segments[0].id]:2.6}};
const xml=toIsoUxmlXml(d),base=fromIsoUxmlXml(xml),group=isoBulkProcessGroups(base).groups.find(g=>g.label==='Line No GROUP-A');
assert.ok(group);const variant=planIsoBulkProcess(base,{caseId:'OPE2',key:group.key,values:{tOperate:'160',internalMPa:'2.2',fluidDensityKgM3:'900'}});
assert.ok(variant.doc,variant.error);assert.deepEqual(variant.rows.map(v=>v.id),['S2']);const groupedXml=toIsoUxmlXml(variant.doc),reopened=fromIsoUxmlXml(groupedXml),sourceOut=runIsoSolver(reopened,'AUTO'),r=sourceOut.raw?.results;
assert.ok(r?.cases,JSON.stringify(sourceOut.warnings));const expected={sourcePin:pin,nativeSha256:hash(xml),geometry:{nodes:d.nodes.length,members:d.segments.length,arcs:d.segments.filter(s=>s.meta.arc).length},status:sourceOut.status,group:group.key,sourceRows:variant.rows,variantSha256:hash(groupedXml),cases:{},ranges:{}};
for(const [id,c] of Object.entries(r.cases)){const f=c.frame.results;expected.cases[id]={caseStatus:c.status,frameStatus:c.frame.status,massKg:f.totalMassKg,nodes:Object.fromEntries(d.nodes.map(n=>[n.id,[f.nodeResults[n.id].reaction,f.nodeResults[n.id].displacement]])),members:Object.fromEntries(Object.entries(f.elementResults).map(([id,e])=>[id,[e.sourceMemberId,e.localEndForces,e.nominalMaxEquivalentStressMPa,e.intensifiedMaxEquivalentStressMPa,e.thermalStrain,e.pressureStrain]])),faces:f.contact.records.map(q=>[q.id,q.nodeId,q.mode,q.normalReactionN,q.clearanceMm]),ownerMass:f.massProperties.rows.map(m=>[m.id,m.knownDryKg,m.fluidKg,m.insulationKg,m.knownMassKg])};console.log(id,c.status,c.frame.status,f.totalMassKg,f.nodeResults[far].displacement,f.contact.records.map(q=>[q.id,q.mode,q.normalReactionN,q.clearanceMm]));}
for(const [id,x] of Object.entries(r.ranges))expected.ranges[id]={from:x.from,to:x.to,status:x.status,members:Object.fromEntries(Object.entries(x.members).map(([id,v])=>[id,v.stressMPa]))};
assert.deepEqual(Object.keys(expected.cases),['SUS','OPE1','OPE2','SUS2','HYD']);assert.deepEqual(Object.keys(expected.ranges),['EXP','EXP2','EXP12']);
const folder='tests/fixtures/uxml/pts-ope2-group/',json=JSON.stringify(expected,null,2)+'\n';
if(process.argv.includes('--write')){fs.writeFileSync(folder+'source-project.uxml',xml);fs.writeFileSync(folder+'source-oracle.json',json);fs.writeFileSync(folder+'source-variant.uxml',groupedXml);}else{assert.equal(xml,fs.readFileSync(folder+'source-project.uxml','utf8'));assert.equal(json,fs.readFileSync(folder+'source-oracle.json','utf8'));if(process.argv.includes('--write-variant'))fs.writeFileSync(folder+'source-variant.uxml',groupedXml);else if(fs.existsSync(folder+'source-variant.uxml'))assert.equal(groupedXml,fs.readFileSync(folder+'source-variant.uxml','utf8'));}
console.log('Source group OPE2 variant contact/spring route',expected.geometry,hash(xml));
