/** Verify local binary bytes before starting the separately vendored engine. */
import init from '../../vendor/rust-pipe-stress/wasm-pkg-seq/fea_kernel_rs.js';
import { solvePipeStressWasmCandidate } from '../../vendor/rust-pipe-stress/pipeStressWasmCandidate.js';
import { createAcceptedPipeReferenceReceipt } from '../../vendor/rust-pipe-stress/pipeStressReferenceReceipt.js';
import { canonicalPriorEvidenceJson } from '../../vendor/rust-pipe-stress/pipeStressPriorEvidence.js';
import {planEventAlignedPath} from './isoRustEventSchedule.js';
import { digestBytes,digestText } from './isoRustPrior.js';
export const RUST_WASM_SHA256='46feb9e3b564079a07b7225fc2e1b5e36e393c38541b4401518b9911ce239a4f';
export const RUST_ENGINE_VERSION='CFDEI_Analysis@43b294b6f68701d4a57ef3a4f8a3b1e90f971440/Rust-WASM-v1.3';
let boot;
export async function loadIsoRustEngine(bytes){
  if(bytes!==undefined){
    if(await digestBytes(bytes)!==RUST_WASM_SHA256)throw Error('Rust cold reference HOLD · local WASM digest mismatch');
    await init({module_or_path:bytes});return;
  }
  if(!boot)boot=(async()=>{
    const res=await fetch(new URL('../../vendor/rust-pipe-stress/wasm-pkg-seq/fea_kernel_rs_bg.wasm',import.meta.url));
    if(!res.ok)throw Error('Rust cold reference HOLD · local WASM unavailable ('+res.status+')');
    const data=await res.arrayBuffer();
    if(await digestBytes(data)!==RUST_WASM_SHA256)throw Error('Rust cold reference HOLD · local WASM digest mismatch');
    await init({module_or_path:data});
  })();
  try{await boot;}catch(e){boot=undefined;throw e;}
}
export async function solveIsoRustPrepared(prepared,bytes){
  await loadIsoRustEngine(bytes);
  let spec=structuredClone(prepared.spec);
  if(prepared.route==='LIVE_REVIEW'){
    const inputHash=await digestText(canonicalPriorEvidenceJson(prepared.common));
    spec.referenceCase.evidenceRef='Owner-reviewed current sketch · canonical cold input SHA-256 '+inputHash;
    spec.reviewedSource={networkId:'iso-live-cold:'+inputHash,nodeIds:prepared.nodeIds,supportRecordIds:prepared.supportIds};
  }
  const aligned=prepared.route==='LIVE_REVIEW'&&prepared.eventSchedule?await planEventAlignedPath(spec,solvePipeStressWasmCandidate,prepared.eventSchedule):null;
  if(aligned)spec=aligned.spec;
  const result=aligned?aligned.result:await solvePipeStressWasmCandidate(spec);
  const receipt=await createAcceptedPipeReferenceReceipt(spec,result,digestText);
  return {receipt,result,...(aligned?{scheduleReceipt:aligned.scheduleReceipt,warnings:aligned.warnings}:{}),engineVersion:RUST_ENGINE_VERSION,wasmSha256:RUST_WASM_SHA256,inputSha256:await digestText(canonicalPriorEvidenceJson(spec))};
}
