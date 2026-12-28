// Original independent ISO Draw registry replay at the frozen source commit.
// Explicit synthetic non-overlap declarations, NOT actual WT01 fitting volumes.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';import {execFileSync} from 'node:child_process';import assert from 'node:assert/strict';
const source=path.resolve(process.argv[2]),pin='622edddc88d560f0228f4f19c3757c55ec352f67';
assert.equal(execFileSync('git',['-C',source,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),pin);
const {createIso3dEngine}=await import(pathToFileURL(path.join(source,'src/iso3d/solvers/isoSolverRegistry.js')));
const engine=createIso3dEngine(),nodes=[['A',0,0,0],['C',200,0,0],['B',500,0,0],['D',200,150,0]].map(([id,x,y,z])=>({id,x,y,z,restraint:id==='A'?'ANCHOR':'FREE'}));
const segments=[['T1','A','C','EP1',2000000,300,20,100],['T2','C','B','EP2',3000000,300,20,100],['T3','C','D','BP',1000000,180,10,100]].map(([id,startNodeId,endNodeId,teePortRole,fluidVolumeMm3,insulationOdMm,insulationMm,insulationDensityKgM3])=>({id,startNodeId,endNodeId,type:'TEE',diameter:teePortRole==='BP'?100:168.3,thickness:5,material:'Carbon Steel',meta:{rigid:true,massOwnerId:'TEE-A',sourceSegmentId:'TEE-A:SEG',teePortRole,massScope:'OWNER',massKg:42,fluidDensityKgM3:800,fluidVolumeMm3,insulationOdMm,insulationMm,insulationDensityKgM3}}));
const settings={thermalEnabled:false,accelerationMmS2:[0,0,-10000],pressure:{internalMPa:0,externalMPa:0,axialBasis:'CLOSED_END_EXTENSION'}};
const variants=[['member-density',{},false],['hydrotest',{fluidDensityOverrideKgM3:1000},false],['empty',{fluidDensityOverrideKgM3:0},false],['signed-acceleration',{accelerationMmS2:[2500,-4000,7000]},false],['reverse-input-order',{},true],['explicit-zero-branch',{},false,true],['signed-rigid-dry-zero',{},false,false,true]];
const controls=variants.map(([id,over,reverse,zero,dryZero])=>{
 const g={unit:'mm',nodes:structuredClone(nodes),segments:structuredClone(reverse?[...segments].reverse():segments)};
 if(zero){const m=g.segments.find(s=>s.id==='T3').meta;m.fluidVolumeMm3=0;m.insulationMm=0;}
 if(dryZero)for(const s of g.segments)s.meta.massKg=0;
 const arms=g.segments.map(s=>({memberId:s.id,portRole:s.meta.teePortRole,fluidVolumeMm3:s.meta.fluidVolumeMm3,insulationOdMm:s.meta.insulationOdMm,insulationMm:s.meta.insulationMm,insulationDensityKgM3:s.meta.insulationDensityKgM3}));
 const review={ownerId:'TEE-A',sourceSegmentId:'TEE-A:SEG',basis:'EXPLICIT_NONOVERLAPPING_ARM_VOLUMES_AND_INSULATION',totalFluidVolumeMm3:arms.reduce((a,b)=>a+b.fluidVolumeMm3,0),arms};
 const request={geometry:g,settings:{...settings,...over},sharedOwnerReviews:[review]};
 const frame=engine.runSolver('spatial-frame-3d',{geometry:g,settings:request.settings}),f=frame.results,m=f.massProperties,row=m.rows[0];assert.equal(m.rows.length,1);
 return {id,request,expected:{status:frame.status,totalKg:m.knownMassKg,dryKg:row.knownDryKg,fluidKg:row.fluidKg,insKg:row.insulationKg,center:row.centerMm,force:m.gravityForceN,moment:m.gravityMomentOriginNmm,owners:m.rows.map(r=>({id:r.id,count:r.count,memberIds:r.memberIds,issues:r.inputIssues,unavailableDry:r.unavailableDry,unavailableFluid:r.unavailableFluid,unavailableInsulation:r.unavailableInsulation})),rigids:Object.fromEntries(Object.entries(f.rigidResults).map(([id,r])=>[id,{dry:r.mass.steelKg,fluid:r.mass.fluidKg,ins:r.mass.insKg,total:r.mass.totalKg,center:r.mass.centerMm,force:r.forceAtRootN,moment:r.momentAtRootNmm}])),nodes:Object.fromEntries(Object.entries(f.nodeResults).map(([id,n])=>[id,{reaction:n.reaction,displacement:n.displacement}]))}};
});
const json=JSON.stringify({sourcePin:pin,controls},null,2)+'\n',file='tests/fixtures/uxml/pts-shared-tee-mass/oracle.json';
if(process.argv.includes('--write'))fs.writeFileSync(file,json);else assert.equal(fs.readFileSync(file,'utf8'),json);
console.log(controls.map(x=>[x.id,x.expected.status,x.expected.totalKg,x.expected.dryKg,x.expected.center]));console.log(controls.length+' original source shared TEE controls');
