import fs from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';import {stationEvaluator} from './station-recovery.mjs';
const [datasets,model,c,correctedFile,priorFile,saRoot,lfeaRoot]=process.argv.slice(2);
assert([datasets,model,c,correctedFile,priorFile,saRoot,lfeaRoot].every(Boolean),'Usage: node reconcile-private.mjs <datasets> <model> <case> <corrected-full.json> <prior-full.json> <pinned-SA-checkout> <pinned-LFEA-checkout>');
const load=(root,p)=>import(pathToFileURL(path.resolve(root,p)).href);
const deps={...await load(lfeaRoot,'src/core/linear-fea-b31-factor-calculator/equations.js'),...await load(saRoot,'src/3d-analysis/weldoletSifReview.js'),...await load(saRoot,'src/3d-analysis/solvers/bm3NativeCase.js'),...await load(saRoot,'src/3d-analysis/solvers/bm3SustainedReview.js')};
const {displacement,stress,referenceFactorDiagnostic,support}=stationEvaluator(deps);
const read=async f=>JSON.parse(await fs.readFile(path.resolve(datasets,f),'utf8')),caseNumber=Number(c);
const src=await read(model+'-stress-source.json'),map=await read(model+'-station-map.json'),sourceInput=await read(model+'-inputs.json'),initial=await read(priorFile),d=await read(correctedFile);
assert.equal(map.sourceSha,d.sourceSha);
const out={name:model,case:caseNumber,expression:src.tables.OUTPUT_COMPONENT_STRESSES.find(r=>r.LCASE_NUM===caseNumber)?.CASE,sourceSha:d.sourceSha,trialHash:d.trialHash};
for(const [label,frameData] of [['native',d],['trial',d],['priorTrial',initial]]){
 const frame=frameData[label==='native'?'native':'trial'];assert(frame?.results.contactConverged);
 const input=frameData.input,project=frameData.project;
 const translations=src.tables.OUTPUT_DISPLACEMENTS.filter(r=>r.LCASE_NUM===caseNumber).map(r=>displacement(frame,input.geometry,map,r));
 const stresses=src.tables.OUTPUT_COMPONENT_STRESSES.filter(r=>r.LCASE_NUM===caseNumber).flatMap(r=>['F','T'].map(side=>{const q=stress(frame,input,project,map,r,side,sourceInput);const diag=referenceFactorDiagnostic(frame,input,project,map,q);return diag?{...q,referenceFactorDiagnostic:diag}:q;}));
 const supports=src.tables.OUTPUT_RESTRAINTS_SUMMARY.filter(r=>r.LCASE_NUM===caseNumber).map(r=>support(frame,input,r));
 out[label]={translations,stresses,supports,residual:frame.results.freeResidualMax};
}
const dest=path.resolve(datasets,model+'-L'+c+'-station-ledger.json');
await fs.writeFile(dest,JSON.stringify(out,null,2));
console.log('Private station ledger written: '+path.basename(dest));
