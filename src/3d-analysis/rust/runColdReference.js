import {ENGINE_COMMIT,ENGINE_SHA,digestBytes,digestText,coldInputText,compileLiveColdReference} from './adapter.js';
import {prepareArchivedColdReference} from './priorReference.js';
import {projectColdResult} from './projectResults.js';
import {eventScheduleOptions,planEventAlignedPath} from './eventSchedule.js';
import {canonicalPriorEvidenceJson} from '../../vendors/cfdei-rust-v13/pipeStressPriorEvidence.js';
import {createAcceptedPipeReferenceReceipt} from '../../vendors/cfdei-rust-v13/pipeStressReferenceReceipt.js';
import {solvePipeStressWasmCandidate} from '../../vendors/cfdei-rust-v13/pipeStressWasmCandidate.js';
let initialized;
async function initialize(bytes){
 // Browser fetch is local, and must match the frozen artifact before execution.
 const binary=bytes??await fetch(new URL('../../vendors/cfdei-rust-v13/wasm-pkg-seq/fea_kernel_rs_bg.wasm',import.meta.url)).then(r=>{if(!r.ok)throw Error('Local packaged WASM unavailable');return r.arrayBuffer();});
 if(await digestBytes(binary)!==ENGINE_SHA)throw Error('Local WASM artifact SHA-256 mismatch; solver withheld.');
 const wasm=await import('../../vendors/cfdei-rust-v13/wasm-pkg-seq/fea_kernel_rs.js');
 await wasm.default({module_or_path:binary});
}
export async function prepareReference(input){
 if(input.origin==='ARCHIVED_PRIOR_REFERENCE')return prepareArchivedColdReference(input);
 if(input.origin!=='LIVE_MODEL')throw Error('Unknown reference origin.');
 const sha=await digestText(coldInputText(input.snapshot));
 return compileLiveColdReference(input.snapshot,input.review,sha);
}
export async function runColdReference(input,{wasmBytes}={}){
 let p=await prepareReference(input);
 if(p.status!=='READY')return p;
 const hash=await digestText(canonicalPriorEvidenceJson(p.spec));
 if(!input.acceptedSpecSha256||hash!==input.acceptedSpecSha256)throw Error('Reviewed canonical input changed or was not explicitly accepted.');
 await (initialized??=initialize(wasmBytes).catch(e=>{initialized=null;throw e;}));
 const scheduleRequested=input.origin==='LIVE_MODEL'&&input.scheduleMode==='EVENT_ALIGNED';
 let raw,scheduleReceipt=null,finalHash=hash;
 if(scheduleRequested){
   const options=eventScheduleOptions(input.scheduleOptions);
   const configHash=await digestText(canonicalPriorEvidenceJson({mode:'EVENT_ALIGNED',...options}));
   if(input.acceptedScheduleSha256!==configHash)throw Error('Reviewed event schedule policy changed or was not explicitly accepted.');
   const plan=await planEventAlignedPath(p.spec,solvePipeStressWasmCandidate,options);
   finalHash=await digestText(canonicalPriorEvidenceJson(plan.spec));
   p={...p,spec:plan.spec,warnings:[...p.warnings,...plan.warnings]};
   raw=plan.result;
   const report={...plan.scheduleReceipt,reviewedBaseSpecSha256:hash,scheduleConfigSha256:configHash,finalCanonicalSpecSha256:finalHash};
   scheduleReceipt={...report,scheduleReceiptSha256:await digestText(canonicalPriorEvidenceJson(report))};
 }else raw=await solvePipeStressWasmCandidate(p.spec);
 const receipt=await createAcceptedPipeReferenceReceipt(p.spec,raw,digestText);
 const projected=projectColdResult(p,raw);
 let comparison=null;
 if(input.engine==='COMPARE_BOTH'){
   try{const {compareLegacyCold}=await import('./legacyCompare.js');comparison=compareLegacyCold(p,projected);}catch(e){comparison={status:'HOLD',message:String(e.message??e)};}
 }
 return {status:'REFERENCE_CALCULATED',engineCommit:ENGINE_COMMIT,wasmSha256:ENGINE_SHA,inputSha256:finalHash,...(scheduleReceipt?{reviewedInputSha256:hash,scheduleReceipt}:{}),receipt,projected,comparison,warnings:p.warnings};
}
