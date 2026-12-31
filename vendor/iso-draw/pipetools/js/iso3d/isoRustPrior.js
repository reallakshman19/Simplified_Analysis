/** Isolated original-source reference replay, NOT a solve of an unrepaired current drawing. */
import { auditPriorColdEvidence,canonicalPriorEvidenceJson } from '../../vendor/rust-pipe-stress/pipeStressPriorEvidence.js';
import { preparePriorColdProjection,buildPriorColdMechanicalSpec } from '../../vendor/rust-pipe-stress/pipeStressPriorColdProjection.js';
import { verifyPriorColdSchedule } from '../../vendor/rust-pipe-stress/pipeStressPriorSchedule.js';
import { need } from './isoRustMembers.js';
export const digestBytes=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
export const digestText=s=>digestBytes(new TextEncoder().encode(s));
export {getCiiPayload} from './isoRustOptions.js';
const payloadBytes=payload=>{
  need(typeof payload==='string'&&payload.split('.').length===2,'Source UXML','embedded CII original bytes unavailable; import original CII geometry-review UXML');
  const [header,body]=payload.split('.');
  const bytes=Uint8Array.from(atob(body),c=>c.charCodeAt(0));
  need(atob(header).length===32,'Source UXML','invalid embedded source custody envelope');
  return {bytes};
};
export async function prepareIsoRustPrior(files,sourcePayload,auto=false){
  const {bytes}=payloadBytes(sourcePayload);
  need(files?.cii&&files?.canonical&&files?.schedule&&files?.peer,'Reference files','choose original CII, canonical JSON, prior source receipt and paired receipt');
  const [sourceHash,embeddedHash,inputHash]=await Promise.all([
    digestBytes(files.cii),digestBytes(bytes),digestText(canonicalPriorEvidenceJson(files.canonical.input))
  ]);
  need(sourceHash===embeddedHash,'Source custody','uploaded CII hash differs from embedded original CII bytes');
  const inventory=auditPriorColdEvidence(files.canonical,sourceHash,inputHash);
  need(inventory.verifiedCustody,'Prior reference',inventory.issues.join(' · '));
  const projection=preparePriorColdProjection(files.canonical,inventory);
  const schedule=await verifyPriorColdSchedule(files.canonical,files.schedule,files.peer,inventory,digestText);
  const spec=buildPriorColdMechanicalSpec(projection,schedule,'DOUBLE_DOUBLE_SPARSE_REFERENCE');
  if(auto)delete spec.referenceCase.loadFractions;
  const old=files.canonical.input;
  const common={geometry:old.geometry,baseSettings:old.baseSettings??old.settings};
  const externalH=Object.fromEntries(Object.entries(common.baseSettings.nodeOverrides??{}).map(([id,o])=>[id,o.loads?.z??0]));
  return {spec,common,inventory,schedule,nodeIds:projection.nodeIds,supportIds:projection.supportIds,massKg:projection.massKg,
    sourceMemberIds:projection.sourceMemberIds,externalH,bilinearLaws:old.laws??[],route:'PRIOR_SOURCE_REFERENCE',auto,
    warnings:['Exact original CII and prior canonical digests verified; paired prior schedule verified. This is a separate diagnostic mechanical reference, not the current UXML drawing solve or engineering release.',...projection.warnings]};
}
