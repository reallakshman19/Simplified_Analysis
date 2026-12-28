// Exact original source AUTO frame + original component local solid recovery.
// Centered control is a distinct source-authored synthetic variant.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';
const root='tests/fixtures/uxml/pts-rigid-named-cases/',source=path.resolve(process.argv[2]),pin='622edddc88d560f0228f4f19c3757c55ec352f67';assert.equal(execFileSync('git',['-C',source,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),pin);const load=p=>import(pathToFileURL(path.join(source,p)));
const {fromIsoUxmlXml,toIsoUxmlXml}=await load('src/iso3d/isoUxmlCodec.js'),{runIsoSolver}=await load('src/iso3d/isoSolverCompiler.js'),{recoverRigid}=await load('src/iso3d/solvers/engine/frame/componentRecovery.js');
const raw=fs.readFileSync(root+'source-project.uxml','utf8'),doc=fromIsoUxmlXml(raw),v=doc.segments.find(s=>s.id==='S2');v.meta.massCenterFraction=.5;v.meta.massCenterOffsetMm=[0,0,0];
const centered=toIsoUxmlXml(doc),file=root+'centered-source-project.uxml';if(process.argv.includes('--write'))fs.writeFileSync(file,centered);else assert.equal(centered,fs.readFileSync(file,'utf8'));
const profile={enabled:true,poisson:.3,layers:8,divisions:24,source:'Synthetic reviewed rotational profile; explicit radial annulus, not vendor contour.',solidStations:[{fraction:0,odMm:168.3,effectiveWallMm:7.11},{fraction:.5,odMm:220,effectiveWallMm:12},{fraction:1,odMm:168.3,effectiveWallMm:7.11}]};
const reference={};
for(const [name,xml,id] of [['offset',raw,'OPE1'],['centered',centered,'OPE2']]){
 const d=fromIsoUxmlXml(xml),s=d.segments.find(s=>s.id==='S2'),f=runIsoSolver(d,'AUTO').raw.results.cases[id].frame.results,m=f.rigidResults.S2;
 const pressure={internalMPa:id==='OPE2'?d.caseInputs.OPE2.memberOverrides.S2.internalMPa:s.meta.internalMPa,externalMPa:0,axialBasis:'CLOSED_END_EXTENSION'};
 const section={odMm:168.3,effectiveWallMm:7.11,normalFactor:1,torsionFactor:1,source:'Explicit synthetic connection reference annulus',allowableMPa:120};
 const review={sourceSha256:createHash('sha256').update(xml).digest('hex'),caseId:id,memberId:'S2',section,profile};
 const r=recoverRigid({id:s.id,diameter:s.diameter,thickness:s.thickness,meta:{pressure,rigidSection:section,localSolid:profile}},m,{},f.caseMechanicalFactor??1);
 assert.equal(r.solid.status,'PARTIAL');reference[name]={review,pressure,expected:{solid:r.solid,stressMPa:r.stressMPa,ratio:r.ratio,mass:{centerMm:m.mass.centerMm,force:m.mass.force,totalKg:m.mass.totalKg},wrench:{forceAtRootN:m.forceAtRootN,momentAtRootNmm:m.momentAtRootNmm}}};console.log(name,id,r.solid.basis,r.solid.stressMPa,r.solid.meshChangePct,r.stressMPa);
}
const json=JSON.stringify({pin,reference},null,2)+'\n';if(process.argv.includes('--write'))fs.writeFileSync(root+'local-solid-oracle.json',json);else assert.equal(json,fs.readFileSync(root+'local-solid-oracle.json','utf8'));
