// Separate synthetic mass/pressure-complete WT01 variant. No modification of
// original source UXML and no assertion of actual vendor cavity/envelope.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';
const source=path.resolve(process.argv[2]),pin='622edddc88d560f0228f4f19c3757c55ec352f67';
assert.equal(execFileSync('git',['-C',source,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),pin);
const load=p=>import(pathToFileURL(path.join(source,p))),{fromIsoUxmlXml,toIsoUxmlXml}=await load('src/iso3d/isoUxmlCodec.js'),{runIsoSolver}=await load('src/iso3d/isoSolverCompiler.js');
const folder='tests/fixtures/uxml/pts-wt01-provisional/',original=fs.readFileSync(folder+'all-dry-reviewed-project.uxml','utf8'),hash=x=>createHash('sha256').update(x).digest('hex');
assert.equal(hash(original),'9bfa5781cccee65d4604f4e22f13e6e194094bd50ae0615eedafcf2292d751a5');
const rows=JSON.parse(fs.readFileSync('src/3d-analysis/run/data/wt01TenCatalogueRows.json','utf8')),d=fromIsoUxmlXml(original);
// Deliberately specified mock values, NOT diameter-derived or vendor claims.
// Each tee's three volumes/envelopes are declared nonoverlapping for this
// numerical qualification control. OLET generated offset remains massless.
const declared={S10:[1900000,300],S11:[2100000,300],S12:[800000,230],S14:[1100000,230],S15:[1200000,230],S16:[400000,180],S17:[500000,340],S18:[50000,260],S19:[9000000,400],S20:[50000,260],S21:[600000,340],S27:[0,0]};
for(const s of d.segments){
 Object.assign(s.meta,{fluidDensityKgM3:800,externalMPa:0,axialBasis:'CLOSED_END_EXTENSION'});
 if(s.meta.rigid){const spec=declared[s.id];assert.ok(spec);s.meta.fluidVolumeMm3=spec[0];if(spec[1]>0)s.meta.insulationOdMm=spec[1];else assert.equal(s.meta.insulationMm,0);}
}
const reviews=['T1','T2'].map(ownerId=>{const group=d.segments.filter(s=>s.meta.massOwnerId===ownerId);assert.equal(group.length,3);const arms=group.map(s=>({memberId:s.id,portRole:s.meta.teePortRole,fluidVolumeMm3:s.meta.fluidVolumeMm3,insulationOdMm:s.meta.insulationOdMm,insulationMm:s.meta.insulationMm,insulationDensityKgM3:s.meta.insulationDensityKgM3}));return {ownerId,sourceSegmentId:group[0].meta.sourceSegmentId,basis:'EXPLICIT_NONOVERLAPPING_ARM_VOLUMES_AND_INSULATION',totalFluidVolumeMm3:arms.reduce((a,b)=>a+b.fluidVolumeMm3,0),arms};});
const xml=toIsoUxmlXml(d),reopened=fromIsoUxmlXml(xml),sourceOut=runIsoSolver(reopened,'AUTO',{}, {componentRows:rows});
const expect={nativeSha256:hash(xml),catalogueSha256:hash(JSON.stringify(rows)),sharedOwnerReviews:reviews,status:sourceOut.status,cases:{}};
for(const [id,c] of Object.entries(sourceOut.raw?.results?.cases??{})){
 const f=c.frame.results,m=f.massProperties;expect.cases[id]={caseStatus:c.status,frameStatus:c.frame.status,massKg:f.totalMassKg,complete:m.complete,nodes:Object.fromEntries(d.nodes.map(n=>[n.id,[f.nodeResults[n.id].reaction,f.nodeResults[n.id].displacement]])),members:Object.fromEntries(Object.entries(f.elementResults).map(([id,e])=>[id,[e.sourceMemberId,e.localEndForces,e.nominalMaxEquivalentStressMPa,e.intensifiedMaxEquivalentStressMPa,e.thermalStrain,e.pressureStrain]])),rigids:Object.fromEntries(Object.entries(f.rigidResults).map(([id,r])=>[id,[r.mass.steelKg,r.mass.fluidKg,r.mass.insKg,r.mass.totalKg,r.mass.centerMm,r.forceAtRootN,r.momentAtRootNmm]])),pressureWarnings:(c.frame.warnings??[]).filter(x=>/Pressure extension on tapered reducer|Cylinder pressure strain is a member approximation/.test(x)),faces:f.contact.records.map(x=>[x.id,x.nodeId,x.mode,x.normalReactionN,x.clearanceMm]),massLedger:m.rows.map(x=>[x.id,x.knownMassKg,x.knownDryKg,x.unavailableDry,x.fluidKg,x.insulationKg,x.unavailableInsulation,x.unavailableFluid])};
 console.log(id,c.status,c.frame.status,f.totalMassKg,m.complete,f.nodeResults.N34.reaction, c.frame.warnings?.filter(x=>/pressure|volume|insulation|unknown|missing/i.test(x)).slice(0,8));
}
assert.equal(Object.keys(expect.cases).length,3);
const json=JSON.stringify(expect,null,2)+'\n';
if(process.argv.includes('--write')){fs.writeFileSync(folder+'explicit-mass-mock-project.uxml',xml);fs.writeFileSync(folder+'explicit-mass-mock-oracle.json',json);fs.writeFileSync('src/3d-analysis/run/data/wt01ExplicitMassReviews.json',JSON.stringify(reviews));}
else{assert.equal(xml,fs.readFileSync(folder+'explicit-mass-mock-project.uxml','utf8'));assert.equal(json,fs.readFileSync(folder+'explicit-mass-mock-oracle.json','utf8'));}
console.log('Source mock SHA',hash(xml),'AUTO',sourceOut.status);
