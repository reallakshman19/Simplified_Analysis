import {runInWorker,isCancelled} from './runInWorker.js';
import {PTS_ISO_UPSTREAM} from '../../core/ptsIso3d/ptsIso3dApi.js';
import {PCD_UPSTREAM} from '../../core/pcd/pcdApi.js';
import {rackReferenceRequest,compareRackReference} from './ptsIndustrialRackReference.js';
import {localSolidInputHash} from './ptsNativeLocalSolidReview.js';
const hold=(status,message)=>({status,message,engineeringQualified:false,result:null});
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export async function runIndustrialRackReference({count,start,signal,workerFactory,run=runInWorker}){
 try{
  const opts={count,start},request=rackReferenceRequest(count,start),hash=await localSolidInputHash(request);
  const oracle=(await import('./fixtures/ptsRackReferenceOracle.json',{with:{type:'json'}})).default,expected=oracle.results[count+'-'+start];
  if(oracle.pin!==PTS_ISO_UPSTREAM.commit||hash!==expected?.inputSha256)throw Error('Original rack fixture digest mismatch');
  const result=await run('pts-industrial-rack-reference',opts,{signal,workerFactory});
  if(signal?.aborted)return hold('CANCELLED','Cancelled.');
  if(result?.scope!=='FIXED_ORIGINAL_SYNTHETIC_RACK_REFERENCE'||result.inputSha256!==hash||!same(result.sourceEngine,PTS_ISO_UPSTREAM)||!same(result.nativeEngine,PCD_UPSTREAM)||result.engineeringQualified!==false)throw Error('Unmatched source/native rack receipt');
  const comparisons=compareRackReference(result.source,expected);
  const nativeStatus=n=>{
   if(n?.status==='CALCULATED'&&n.last==='OPE'&&Array.isArray(n.terminal)&&n.terminal.length===expected.terminal.length&&n.terminal.every(Number.isFinite)&&Number.isFinite(n.dissipation)){
    const vmax=Math.max(...n.terminal.map((v,i)=>Math.abs(v-expected.terminal[i]))),workRelative=Math.abs(n.dissipation/expected.dissipation-1);
    return {status:vmax<=1e-6&&workRelative<=1e-6?'MATCH_REFERENCE':'DIFFERENT_REFERENCE',maxDisplacementDifferenceMm:vmax,relativeWorkDifference:workRelative};
   }
   if(n?.terminal!==null||n?.dissipation!==null||typeof n?.status!=='string')throw Error('Unverified native physical receipt');
   return {status:'HOLD_INCOMPLETE_NATIVE_HISTORY'};
  };
  return {status:'MIGRATED_SOURCE_REFERENCE_VERIFIED',engineeringQualified:false,result:{...result,comparisons,nativeComparison:nativeStatus(result.native),replayComparison:nativeStatus(result.replay)}};
 }catch(err){return hold(isCancelled(err)?'CANCELLED':'NOT_QUALIFIED',err.message);}
}
