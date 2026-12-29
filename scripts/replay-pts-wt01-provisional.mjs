// Usage: node scripts/replay-pts-wt01-provisional.mjs /path/PipingTools_Analysis
// Read source fixture only. Recreate support-reviewed mock, verify exact saved
// project hash and actual source AUTO repeatability; no source repo edits.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const root=path.resolve(process.argv[2]??'.');
assert.equal(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),'622edddc88d560f0228f4f19c3757c55ec352f67');
const load=p=>import(pathToFileURL(path.join(root,p)).href);
const {fromUxmlXml,toUxmlXml}=await load('src/index.js');
const {fromIsoUxmlXml,toIsoUxmlXml}=await load('src/iso3d/isoUxmlCodec.js');
const {runIsoSolver}=await load('src/iso3d/isoSolverCompiler.js');
const original=fs.readFileSync(path.join(root,'pipetools/data/samples/WT01_C2.uxml'),'utf8'),g=fromUxmlXml(original);
const guide=g.components.find(c=>c.id==='S-05'),spring=g.components.find(c=>c.id==='S-06');
for(const a of [guide.rawAttributes,guide.derived.engineeringAttributes]){
 a['PIPETOOLS-SUPPORT-CLEARANCES']=JSON.stringify({clearances:[{role:'rest',axis:'Z',neg:0,pos:'free'},{role:'guide',axis:'Y',neg:3,pos:3}]});
 a['PIPETOOLS-SUPPORT-PRESET']='REST_GUIDE';
}
for(const a of [spring.rawAttributes,spring.derived.engineeringAttributes]){const rows=JSON.parse(a['ENGINEERING-RESTRAINTS']);rows[0].stiffness=2000;a['ENGINEERING-RESTRAINTS']=JSON.stringify(rows);}
g.supports.find(x=>x.componentId==='S-06').restraint.stiffness=2000;
const reviewed=toUxmlXml(g),doc=fromIsoUxmlXml(reviewed),native=toIsoUxmlXml(doc),hash=s=>createHash('sha256').update(s).digest('hex');
const oracle=JSON.parse(fs.readFileSync('tests/fixtures/uxml/pts-wt01-provisional/source-oracle.json','utf8'));
assert.equal(hash(reviewed),oracle.reviewedPublicSha256);assert.equal(hash(native),oracle.nativeSha256);
assert.equal(native,fs.readFileSync('tests/fixtures/uxml/pts-wt01-provisional/native-project.uxml','utf8'));
const a=runIsoSolver(doc,'AUTO'),b=runIsoSolver(fromIsoUxmlXml(native),'AUTO');
assert.equal(a.status,'PARTIAL');assert.equal(b.status,'PARTIAL');
for(const [id,c] of Object.entries(a.raw.results.cases)){
 const f=c.frame.results,r=b.raw.results.cases[id].frame.results;assert.deepEqual(f.nodeResults,r.nodeResults);assert.equal(f.totalMassKg,r.totalMassKg);
 assert.ok(Math.abs(f.totalMassKg-oracle.cases[id].massKg)<1e-7);
 console.log(id,f.totalMassKg,f.nodeResults.N34.reaction);
}
console.log('Exact source mock native project and signed original/reopen results verified.');
// Reproduce the exact explicit catalogue snapshot; this is separate from
// the source empty-loaded-catalogue run above. Select only exact row IDs,
// original matching fitting files, and preserve ambiguous valve variants.
const selected={'PIPE|NPS8|SCH40':'pipes.json','PIPE|NPS6|SCH40':'pipes.json','PIPE|NPS2|SCHSTD':'pipes.json','FLANGE|WN|NPS8|CL150|METRIC':'flanges.json','GASKET|SPIRAL_WOUND|NPS8|CL150|RF':'gaskets-expanded.json','VALVE|GATE|FLANGED|NPS8|CL150|RF':'valves.json','PIPE|NPS4|SCH40':'pipes.json','OLET|WELDOLET|NPS2|SCHSTD':'olets-weldolet.json'};
const ids=[...new Set(doc.segments.map(s=>s.meta?.catalogRowId).filter(Boolean))];
const rows=ids.map(id=>{const p=JSON.parse(fs.readFileSync(path.join(root,'data/normalized',selected[id]),'utf8')),matches=(Array.isArray(p)?p:p.rows??p.records).filter(r=>r.id===id);assert.equal(matches.length,1);return matches[0];});
const catalogue=JSON.parse(fs.readFileSync('tests/fixtures/uxml/pts-wt01-provisional/catalogue-oracle.json','utf8'));
assert.equal(hash(JSON.stringify(rows)),catalogue.catalogueSha256);assert.equal(JSON.stringify(rows),fs.readFileSync('src/3d-analysis/run/data/wt01CatalogueRows.json','utf8'));
const check=(actual,ref)=>{assert.equal(actual.status,'PARTIAL');for(const [id,c] of Object.entries(actual.raw.results.cases))assert.ok(Math.abs(c.frame.results.totalMassKg-ref.cases[id].massKg)<1e-7);};
check(runIsoSolver(fromIsoUxmlXml(native),'AUTO',{}, {componentRows:rows}),catalogue);
// Actual original source raw valve field provenance explicitly names RF/RTJ
// weight (144 kg). S27 is generated header centerline radial offset, not a
// second physical OLET body. This is a separate reviewed mock; no guessed
// tee dry mass or rigid body insulation/fluid geometry.
const variant=fromIsoUxmlXml(native),valve=variant.segments.find(s=>s.id==='S19'),offset=variant.segments.find(s=>s.id==='S27');
const sourceValve=g.components.find(c=>c.id===valve.meta.sourceComponentId),field=JSON.parse(sourceValve.rawAttributes['CATALOGUE-FIELD-SOURCES']).weight;
assert.equal(field.sourceField,'rfRtjKg');assert.equal(field.sourceValue,144);
assert.equal(offset.meta.rigid,true);assert.equal(offset.meta.sourceComponentId,variant.segments.find(s=>s.id==='S25').meta.sourceComponentId);
valve.meta.catalogWeightKey=field.sourceField;Object.assign(offset.meta,{massKg:0,fluidVolumeMm3:0,insulationMm:0});
const variantXml=toIsoUxmlXml(variant),variantOracle=JSON.parse(fs.readFileSync('tests/fixtures/uxml/pts-wt01-provisional/reviewed-owners-oracle.json','utf8'));
assert.equal(hash(variantXml),variantOracle.nativeSha256);assert.equal(variantXml,fs.readFileSync('tests/fixtures/uxml/pts-wt01-provisional/reviewed-owners-project.uxml','utf8'));
check(runIsoSolver(fromIsoUxmlXml(variantXml),'AUTO',{}, {componentRows:rows}),variantOracle);
console.log('Source catalogue snapshot and separate exact reviewed owner variant verified.');
// Separate all-dry mock: exact source reducing tee rows at matching declared
// run/branch nominal sizes, schedule 40 and c2e dimensions. Source labels
// these as approximate weights; do not treat as certified body masses.
const fittings=JSON.parse(fs.readFileSync(path.join(root,'data/normalized/fittings.json'),'utf8')),f=Array.isArray(fittings)?fittings:fittings.rows??fittings.records,ten=[...rows];
for(const [owner,id] of [['T1','FITTING|TEE_REDUCING|NPS8x6|SCH40|METRIC'],['T2','FITTING|TEE_REDUCING|NPS6x4|SCH40|METRIC']]){
 const candidates=f.filter(x=>x.id===id);assert.equal(candidates.length,1);const row=candidates[0],arms=variant.segments.filter(s=>s.meta.massOwnerId===owner);assert.equal(arms.length,3);
 for(const s of arms){assert.equal(s.meta.c2eMm,s.meta.teePortRole==='BP'?row.dimensions.branchCenterToEndMm.value:row.dimensions.centerToEndMm.value);s.meta.catalogRowId=id;s.meta.catalogWeightKey='weightKg';}
 ten.push(row);
}
const allDryXml=toIsoUxmlXml(variant),allDryOracle=JSON.parse(fs.readFileSync('tests/fixtures/uxml/pts-wt01-provisional/all-dry-reviewed-oracle.json','utf8'));
assert.equal(hash(allDryXml),allDryOracle.nativeSha256);assert.equal(allDryXml,fs.readFileSync('tests/fixtures/uxml/pts-wt01-provisional/all-dry-reviewed-project.uxml','utf8'));
assert.equal(hash(JSON.stringify(ten)),allDryOracle.catalogueSha256);assert.equal(JSON.stringify(ten),fs.readFileSync('src/3d-analysis/run/data/wt01TenCatalogueRows.json','utf8'));
check(runIsoSolver(fromIsoUxmlXml(allDryXml),'AUTO',{}, {componentRows:ten}),allDryOracle);
console.log('Source dimension-matched approximate tee dry owner rows verified; original shape and source fixture unchanged.');
