import {ptsIsoDiagnosticInputSha} from '../core/ptsIso3d/ptsIso3dApi.js';
import {previewPtsCalcContactDiagnostic} from '../3d-analysis/run/ptsIsoContactDiagnostic.js';
// Recompile from the live authored archive and actual controls, never echo
// the result's scope or digest into the current-identity gate.
export async function captureCurrentPtsContactBinding(readState,options){
 const frozen=structuredClone(options);
 const state=readState(),p=previewPtsCalcContactDiagnostic(state,frozen);
 if(p.status!=='READY')return null;
 const inputSha256=await ptsIsoDiagnosticInputSha(p.request);
 const live=readState(),again=previewPtsCalcContactDiagnostic(live,frozen);
 if(again.status!=='READY'||!p.snapshot.matches(live,null)||again.archiveKey!==p.archiveKey||live.analysisRevision!==state.analysisRevision)return null;
 // Request projection is deterministic; rechecking exact object bytes also
 // catches retained controls or geometry changed during the digest.
 if(JSON.stringify(again.request)!==JSON.stringify(p.request)||JSON.stringify(options)!==JSON.stringify(frozen))return null;
 const archiveWitness=JSON.stringify(live.archivedSourceSketch);
 return {fingerprint:p.request.scope.fingerprint,revision:p.request.scope.revision,inputSha256,
  hasAuthoredFace:(nodeId,rowId,faceId)=>{const latest=readState();return latest.analysisRevision===state.analysisRevision&&p.snapshot.matches(latest,null)&&JSON.stringify(latest.archivedSourceSketch)===archiveWitness&&JSON.stringify(options)===JSON.stringify(frozen)&&again.faceMap.some(f=>f.nodeId===nodeId&&f.rowId===rowId&&f.id===faceId);}};
}
