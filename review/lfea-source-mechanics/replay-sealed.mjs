import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {materializeReview,hashRecord} from './materialize.mjs';
const register=JSON.parse(await fs.readFile(new URL('evidence.json',import.meta.url),'utf8'));
export async function replaySealed(alias,input){
 const item=register.sealedCases.find(x=>x.id===alias);
 assert(item,'Unknown sealed case alias; arbitrary source input is not accepted by this review runner.');
 assert.equal(hashRecord(input),item.inputSha256,'Input is not the frozen reviewed case.');
 const materialized=await materializeReview();
 try{
  const result=materialized.engine.runSolver(item.method,structuredClone(input));
  const resultSha256=hashRecord(result);
  assert.equal(resultSha256,item.resultSha256,'Private replay does not reproduce frozen trial receipt.');
  return {alias,inputSha256:item.inputSha256,resultSha256,status:result.status,engineeringQualified:false,release:'HOLD'};
 }finally{await materialized.cleanup();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [alias,file]=process.argv.slice(2);assert(alias&&file,'Usage: node replay-sealed.mjs <alias> <owner-provided exact compiled-input.json>');
 console.log(JSON.stringify(await replaySealed(alias,JSON.parse(await fs.readFile(file,'utf8'))),null,2));
}
