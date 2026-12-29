/** An archival replay is NOT a model conversion, nor a bypass of live Error Check.
 * Original bytes, canonical evidence and paired old receipts are all separately authenticated.
 */
import {auditPriorColdEvidence,canonicalPriorEvidenceJson} from '../../vendors/cfdei-rust-v13/pipeStressPriorEvidence.js';
import {preparePriorColdProjection,buildPriorColdMechanicalSpec} from '../../vendors/cfdei-rust-v13/pipeStressPriorColdProjection.js';
import {verifyPriorColdSchedule} from '../../vendors/cfdei-rust-v13/pipeStressPriorSchedule.js';
import {digestBytes,digestText} from './adapter.js';

export async function prepareArchivedColdReference({sourceBytes,evidence,priorReceipt,peerReceipt,independentAuto=false}){
  const sourceHash=await digestBytes(sourceBytes),inputHash=await digestText(canonicalPriorEvidenceJson(evidence.input));
  const inventory=auditPriorColdEvidence(evidence,sourceHash,inputHash);
  if(!inventory.verifiedCustody)throw Error('Archived reference HOLD: '+inventory.issues.join(' '));
  const p=preparePriorColdProjection(evidence,inventory);
  const schedule=await verifyPriorColdSchedule(evidence,priorReceipt,peerReceipt,inventory,digestText);
  const spec=buildPriorColdMechanicalSpec(p,schedule,'DOUBLE_DOUBLE_SPARSE_REFERENCE');
  if(independentAuto)delete spec.referenceCase.loadFractions;
  const mapping={nodeIds:p.nodeIds,supportIds:p.supportIds,sourceMemberIds:p.sourceMemberIds,parentByElement:Object.fromEntries(p.elements.map(e=>[e.id,e.sourceChord?.sourceMemberId??e.id])),axis:'Z',origin:'ARCHIVED_PRIOR_REFERENCE'};
  return {status:'READY',spec,mapping,inventory,schedule,massKg:p.massKg,warnings:[...p.warnings,'The archived, source-reviewed canonical input is distinct from the live canvas; no live UXML is interpreted or changed by this replay.'], priorInput:evidence.input};
}
