// Native replay is reference-free. Optional comparison runs after the solve.
import {readFile} from 'node:fs/promises';
import {convertBm3Accdb} from './bm3-accdb-projection.mjs';
import {runBm3SourceCaseReport} from '../src/3d-analysis/solvers/bm3NativeCase.js';
const [accdb,out,profileFile,lfea,caseText,option,...extra]=process.argv.slice(2);
if(!accdb||!out||!profileFile||!lfea||!/^\d+$/u.test(caseText??'')||(option!==undefined&&option!=='--compare')||extra.length){
 throw Error('Usage: node scripts/sa-sustained-source-replay.mjs <model.accdb> <report.out> <profile.json> <pinned-LFEA-checkout> <case-number> [--compare]');
}
const [bytes,reportBytes,profile]=await Promise.all([readFile(accdb),readFile(out),readFile(profileFile,'utf8')]);
const {uxml,summary,inputArchive}=await convertBm3Accdb(bytes,lfea,profile,reportBytes);
const project=inputArchive.projectionAuthority;
if(!project.sustainedReplay)throw Error('This command expects a reviewed sustained-replay profile.');
const result=await runBm3SourceCaseReport({payload:uxml,project,expectedDigest:summary.accdbSha256,caseNumber:Number(caseText)});
const source={accdbSha256:summary.accdbSha256,uxmlSha256:summary.uxmlSha256,profileSha256:project.jobProfileSha256,
 reportSha256:project.sustainedReplay.reportSha256,edition:project.edition,bourdon:project.bourdon,
 ambientC:project.sustainedReplay.ambientC,pressureCase:project.sustainedReplay.expression};
if(option==='--compare'){
 // Read stored reference results only after the native solve has completed.
 const {reviewedSustainedReference}=await import('./reviewed-sustained-reference.mjs');
 const {buildReviewedSustainedLedger}=await import('./reviewed-sustained-ledger.mjs');
 const reference=reviewedSustainedReference(bytes,lfea,project,inputArchive.tables);
 console.log(JSON.stringify(buildReviewedSustainedLedger({source,project,result,reference,report:reportBytes.toString('latin1')}),null,2));
}else console.log(JSON.stringify({source,...result},null,2));
