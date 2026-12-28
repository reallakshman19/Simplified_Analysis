import {buildCompoundReference,COMPOUND_REFERENCE_CASES,COMPOUND_REFERENCE_SCHEMA,COMPOUND_REFERENCE_TASK,compareCompoundReference} from '../../core/ptsIso3d/ptsCompoundContactReference.js';
import {PTS_ISO_UPSTREAM,ptsIsoDiagnosticInputSha} from '../../core/ptsIso3d/ptsIso3dApi.js';
import {runInWorker,isCancelled} from './runInWorker.js';
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x,same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const held=(message,status='NOT_QUALIFIED')=>({status,message,engineeringQualified:false,authority:'SOURCE_INDEPENDENT_FIXED_SYNTHETIC_REFERENCE',result:null});
export async function runCompoundContactReferenceHost({caseId,signal,workerFactory,run=runInWorker}){
 if(!COMPOUND_REFERENCE_CASES.some(c=>c.id===caseId))return held('Unknown fixed reference.');
 try{
  const ref=buildCompoundReference(caseId),r=await run(COMPOUND_REFERENCE_TASK,{schema:COMPOUND_REFERENCE_SCHEMA,caseId},{signal,workerFactory});
  if(signal?.aborted)return held('Cancelled.','CANCELLED');
  if(r?.engineeringQualified!==false||r?.authority!=='SOURCE_INDEPENDENT_FIXED_SYNTHETIC_REFERENCE')return held('Unrecognized fixed reference receipt.');
  if(ref.nonunique)return r.status==='NOT_QUALIFIED'&&r.caseId===caseId&&!r.result&&same(r.engine,PTS_ISO_UPSTREAM)&&same(r.nonunique,ref.expected)?r:held('Non-unique reference receipt mismatch.');
  const sha=await ptsIsoDiagnosticInputSha(ref.input);
  if(r.receipt?.caseId!==caseId||r.receipt?.inputSha256!==sha||!same(r.receipt?.engine,PTS_ISO_UPSTREAM)||r.receipt?.engineeringQualified!==false)return held('Reference input or solver receipt mismatch.');
  if(r.status==='NOT_QUALIFIED'&&!r.result)return r;
  if(r.status!=='REFERENCE_VERIFIED'||!same(r.result?.expected,ref.expected))return held('Independent reference result mismatch.');
  const compare=compareCompoundReference({status:'CALCULATED',results:r.result.frame},ref.expected);
  if(compare.errors.length||!same(compare.rows,r.result.comparisons))return held('Independent signed result coverage mismatch.');
  return r;
 }catch(e){return held(isCancelled(e)?'Cancelled.':String(e.message??e),isCancelled(e)?'CANCELLED':'NOT_QUALIFIED');}
}
