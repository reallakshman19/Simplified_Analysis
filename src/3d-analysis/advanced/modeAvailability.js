import {modeMesh} from './modeShape.js';
// PR49 solvePcdModes exposes scalar modal summaries only, not mesh eigenvectors.
// Do not infer a shape from frequency or effective mass.
export function modeAvailability(result,revision) {
  if(!result)return {status:'not-run',message:'Run Modes (PCD) in the inspector.'};
  if(result.revision!==revision)return {status:'stale',message:'Model changed since modes run.'};
  if(result.pending)return {status:'pending',message:'Modes running.'};
  if(!result.modes?.length)return {status:'unavailable',message:'No modal results returned.'};
  if(result.modes.some(m=>modeMesh(m,result)))return {status:'available',message:'Mapped PCD mode shapes available; choose mode and display amplitude.'};
  return {status:'summary-only',message:'Frequencies and participation available; no complete translational mesh eigenvector returned. Animation unavailable.'};
}
