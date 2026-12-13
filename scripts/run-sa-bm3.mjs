import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {bm3CaseNumbers,bm3NativeEquilibriumLimit,prepareBm3NativeCase,solveBm3NativeCase} from '../src/3d-analysis/solvers/bm3NativeCase.js';
import {BM3_INPUTS} from './bm3-accdb-projection.mjs';

const [name,inputDir,receiptDir,lfea,...only]=process.argv.slice(2);
const model=BM3_INPUTS.find(m=>m.name===name);
if(!model||!inputDir||!receiptDir||!lfea)throw Error('Usage: node scripts/run-sa-bm3.mjs <model> <BM3 directory> <private receipt dir> <LFEA reader checkout> [case numbers]');
const cases=only.length?only.map(Number):bm3CaseNumbers(name);
assert.ok(cases.every(id=>bm3CaseNumbers(name).includes(id)));
const summary=JSON.parse(await fs.readFile(join(receiptDir,'SA-'+name+'.summary.json'),'utf8'));
const uxml=await fs.readFile(join(receiptDir,'SA-'+name+'.uxml'),'utf8');
const bytes=await fs.readFile(join(inputDir,name+'.ACCDB'));
const sha=x=>createHash('sha256').update(x).digest('hex');
assert.equal(sha(bytes),model.sha);
assert.equal(summary.uxmlSha256,sha(uxml));
const {readAccdbNamedTables}=await import(pathToFileURL(join(resolve(lfea),'src/core/fea-benchmarks/caesar-accdb-reader-core.js')).href);
const caesar=await readAccdbNamedTables(bytes,['OUTPUT_RESTRAINTS_SUMMARY','OUTPUT_DISPLACEMENTS']);
const graph=prepareSourceImport('uxml',uxml);
const vec=(r,k)=>['X','Y','Z'].map(x=>Number(r[k+x]));
const toSa=([x,y,z])=>[x,-z,y];
const compare=(a,b)=>{const abs=Math.hypot(...a.map((x,i)=>x-b[i])),norm=Math.hypot(...b);return {abs,norm,pass:abs<100||abs<=.05*norm};};
let stalled=false,withoutAgreement=false;
for(const number of cases){
 const refs=caesar.OUTPUT_RESTRAINTS_SUMMARY.rows.filter(x=>x.LCASE_NUM===number);
 assert.equal(refs.length,name==='1001-P'?8:5);
 try{
  const input=prepareBm3NativeCase(graph,summary.project,number,model.sha);
  const frame=solveBm3NativeCase(input);
  const reactions=frame.results?.nodeResults, residual=frame.results?.freeResidualMax;
  if(frame.status==='UNDEFINED'||!reactions||frame.results.contactConverged===false||!Number.isFinite(residual)||residual>bm3NativeEquilibriumLimit(frame))throw Error(frame.warnings?.at(-1)??'Native case failed equilibrium or contact.');
  const support=refs.map(r=>{
   const node=String(r.NODE),x=reactions[input.support.native[node]], preload=input.support.preload[node];
   assert.ok(x?.reaction?.length===6,'Missing reaction at source node '+node);
   const f=x.reaction.slice(0,3).map((v,i)=>v+(preload?.axis===i?preload.force:0)),m=x.reaction.slice(3).map(v=>v/1000);
   return {node,force:compare(f,toSa(vec(r,'F')).map(x=>-x)),moment:compare(m,toSa(vec(r,'M')).map(x=>-x))};
  });
  const displacements=caesar.OUTPUT_DISPLACEMENTS.rows.filter(r=>r.LCASE_NUM===number).flatMap(r=>{
   const node=String(r.NODE),match=reactions[input.support.native[node]??'N:'+node];
   return match?.displacement?[{node,mm:Math.hypot(...match.displacement.slice(0,3).map((v,i)=>v-toSa(vec(r,'D'))[i]))}]:[];
  }).sort((a,b)=>b.mm-a.mm);
  const tally={force:support.filter(s=>s.force.pass).length,moment:support.filter(s=>s.moment.pass).length,total:support.length};
  const row={name,number,expression:refs[0].CASE,engine:'SA native PCD',residual,tally,support,
    displacementCount:displacements.length,worstDisplacement:displacements[0]};
  withoutAgreement ||= tally.force+tally.moment < 2*tally.total*.95;
  await fs.writeFile(join(receiptDir,'SA-'+name+'-L'+number+'-native.json'),JSON.stringify(row,null,2)+'\n');
  console.log(JSON.stringify({...row,support:undefined}));
 } catch(error){
  stalled=true;console.log(JSON.stringify({name,number,expression:refs[0].CASE,engine:'SA native PCD',status:'NOT_SCORED',reason:error.message,stack:error.stack?.split('\n').slice(1,3)}));
 }
}
if(stalled||withoutAgreement)process.exitCode=1;
