// Re-run original ISO Draw registry from the pinned read-only source checkout.
// The fixture is engine-level and does not claim source UI / WT02 acceptance.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';import {execFileSync} from 'node:child_process';import assert from 'node:assert/strict';
const source=path.resolve(process.argv[2]),pin='622edddc88d560f0228f4f19c3757c55ec352f67';
assert.equal(execFileSync('git',['-C',source,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),pin);
const {createIso3dEngine}=await import(pathToFileURL(path.join(source,'src/iso3d/solvers/isoSolverRegistry.js')));
const root='tests/fixtures/uxml/pts-rigid-mass-controls/', engine=createIso3dEngine();
const geometry={unit:'mm',nodes:[{id:'A',x:0,y:0,z:0,restraint:'ANCHOR'},{id:'B',x:1000,y:0,z:0,restraint:'FREE'}],segments:[{id:'V',type:'VALVE',startNodeId:'A',endNodeId:'B',diameter:100,thickness:5,material:'Carbon Steel',meta:{rigid:true,massKg:20,fluidDensityKgM3:800,fluidVolumeMm3:2000000,insulationMm:20,insulationDensityKgM3:100,insulationOdMm:300,massCenterFraction:.4,massCenterOffsetMm:[0,50,0]}}]};
const settings={thermalEnabled:false,accelerationMmS2:[0,0,-10000],pressure:{internalMPa:0,externalMPa:0,axialBasis:'CLOSED_END_EXTENSION'}};
const vectors=[
 ['member-density',{},{}],['case-hyd',{}, {fluidDensityOverrideKgM3:1000}],['case-empty',{}, {fluidDensityOverrideKgM3:0}],
 ['explicit-no-volume',{fluidVolumeMm3:null,fluidMassKg:8},{}],
 ['stale-mass-case',{fluidVolumeMm3:null,fluidMassKg:8},{fluidDensityOverrideKgM3:1000}],
 ['empty-with-stale-mass',{fluidVolumeMm3:null,fluidMassKg:8},{fluidDensityOverrideKgM3:0}],
 ['volume-unknown',{fluidVolumeMm3:null},{}],['density-unknown',{fluidDensityKgM3:null},{}],
 ['zero-volume-density-unknown',{fluidVolumeMm3:0,fluidDensityKgM3:null},{}],
 ['envelope-unknown',{insulationOdMm:null},{}],['zero-insulation',{insulationMm:0,insulationOdMm:null,insulationDensityKgM3:null},{}],
 ['insulation-density-unknown',{insulationDensityKgM3:null},{}],
 ['insulation-thickness-unknown',{insulationMm:null},{}],
 ['project-density',{fluidDensityKgM3:null},{fluidDensityKgM3:500}],
 ['project-insulation',{insulationMm:null,insulationDensityKgM3:null},{insulationMm:10,insulationDensityKgM3:200}],
 ['signed-acceleration',{}, {accelerationMmS2:[2500,-4000,7000]}]
];
const controls=vectors.map(([id,meta,over])=>{
 const g=structuredClone(geometry);Object.assign(g.segments[0].meta,meta);const request={geometry:g,settings:{...settings,...over}};
 const result=engine.runSolver('spatial-frame-3d',request),r=result.results;
 assert.ok(r?.massProperties,id+' '+JSON.stringify(result.warnings));const m=r.massProperties,row=m.rows[0],rigid=r.rigidResults.V.mass;
 return {id,request,expected:{status:result.status,totalKg:m.knownMassKg,dryKg:row.knownDryKg,fluidKg:row.fluidKg,insKg:row.insulationKg,fluidUnknown:row.unavailableFluid,insUnknown:row.unavailableInsulation,issues:row.inputIssues,fluidBasis:rigid.fluidBasis,center:row.centerMm,force:m.gravityForceN,moment:m.gravityMomentOriginNmm,reaction:r.nodeResults.A.reaction,tip:r.nodeResults.B.displacement}};
});
const json=JSON.stringify({sourcePin:pin,controls},null,2)+'\n';
if(process.argv.includes('--write'))fs.writeFileSync(root+'oracle.json',json);else assert.equal(fs.readFileSync(root+'oracle.json','utf8'),json);
console.log(controls.map(x=>[x.id,x.expected.totalKg,x.expected.fluidUnknown,x.expected.insUnknown,x.expected.fluidBasis]));console.log(controls.length+' original ISO Draw exact source registry controls');
