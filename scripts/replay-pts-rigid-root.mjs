// Reopen original unchanged PTS UXML and recover from the original AUTO wrench.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';
const root='tests/fixtures/uxml/pts-rigid-named-cases/',source=path.resolve(process.argv[2]),pin='622edddc88d560f0228f4f19c3757c55ec352f67';assert.equal(execFileSync('git',['-C',source,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),pin);const load=p=>import(pathToFileURL(path.join(source,p)));
const {fromIsoUxmlXml}=await load('src/iso3d/isoUxmlCodec.js'),{runIsoSolver}=await load('src/iso3d/isoSolverCompiler.js'),{recoverRigid}=await load('src/iso3d/solvers/engine/frame/componentRecovery.js');
const raw=fs.readFileSync(root+'source-project.uxml','utf8'),doc=fromIsoUxmlXml(raw),out=runIsoSolver(doc,'AUTO').raw.results;
const sourceSha256=createHash('sha256').update(raw).digest('hex'),keys=['Fx','Fy','Fz','Mx','My','Mz','internalMPa','externalMPa'],tensors=['xx','yy','zz','xy','yz','zx'];
const coefficients=Object.fromEntries(tensors.map((t,i)=>[t,Object.fromEntries(keys.map((k,j)=>[k,((i+j)%3-1)*[.003,.005,.002,.0001,.0002,.0001,1.2,.5][j]]))]));
const section={odMm:168.3,effectiveWallMm:7.11,normalFactor:1.2,torsionFactor:1.1,source:'Synthetic reviewed connection annulus, not vendor body or code.',allowableMPa:120},hotspots=[{name:'Synthetic signed tensor at one location',source:'Explicit independent test coefficients, not vendor data.',allowableMPa:100,coefficients}];
const cases={};for(const id of ['SUS','OPE1','OPE2','SUS2','HYD']){
 const m=out.cases[id].frame.results.rigidResults.S2,f=out.cases[id].frame.results,pressure={internalMPa:id==='HYD'?3:id==='OPE2'||id==='SUS2'?2:1.5,externalMPa:0,axialBasis:'CLOSED_END_EXTENSION'};
 // Determine pressure from original fixture's actual declared case/profile.
 const original=doc.segments.find(s=>s.id==='S2');pressure.internalMPa=id==='HYD'?doc.caseInputs.hydrotest.internalMPa:(id==='OPE2'||id==='SUS2'?doc.caseInputs.OPE2?.memberOverrides?.S2?.internalMPa:undefined)??original.meta.internalMPa;
 // original case profile may use lower-case key; confirm fixture case values below.
 const review={sourceSha256,caseId:id,memberId:'S2',section,hotspots},r=recoverRigid({id:'S2',diameter:original.diameter,thickness:original.thickness,meta:{pressure,rigidSection:{...section,rigidHotspots:hotspots}}},m,{},f.caseMechanicalFactor??1);
 assert.ok(Number.isFinite(r.root.stressMPa));cases[id]={review,pressure,expected:{root:r.root,hotspots:r.hotspots,wrench:{forceAtRootN:m.forceAtRootN,momentAtRootNmm:m.momentAtRootNmm}}};console.log(id,pressure.internalMPa,r.root.stressMPa,r.hotspots[0].stressMPa);
}
const json=JSON.stringify({pin,sourceSha256,cases},null,2)+'\n';if(process.argv.includes('--write'))fs.writeFileSync(root+'root-oracle.json',json);else assert.equal(json,fs.readFileSync(root+'root-oracle.json','utf8'));
