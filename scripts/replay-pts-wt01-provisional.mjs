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
