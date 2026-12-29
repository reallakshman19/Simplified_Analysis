import { contactResiduals } from './contactFailure.js';

// Residuals are measured on each final trial, including those discarded by cutback.
export function convergenceRow(id, referenceStep, settings, frame, reused) {
  const {contact,solverStatistics} = frame.results;
  const tolN = settings.contactToleranceN ?? 1e-6;
  const tolU = settings.contactToleranceMm ?? 1e-7;
  const counts = {STICK:0,SLIP:0,OPEN:0,NORMAL:0};
  let governing = null;
  const supports = contact.records.map(q=>{
    counts[q.mode]++;
    const activity = reused ? null : contact.trialActivity?.[q.id];
    const slip = Math.hypot(...q.slipMm);
    const friction = Math.hypot(...q.frictionN);
    const forceResidualN = Math.max(0,q.active && !q.bilateral ? -q.normalReactionN : 0,
      friction-q.frictionLimitN, q.mode==='SLIP' && slip>tolU
        ? Math.hypot(...q.frictionN.map((f,i)=>f+q.frictionLimitN*q.slipMm[i]/slip)) : 0);
    const gapResidualMm = Math.max(0,q.active
      ? Math.abs(q.clearanceMm+(q.normalStiffnessNPerMm ? q.normalReactionN/q.normalStiffnessNPerMm : 0))
      : -q.clearanceMm, q.mode==='STICK' ? slip : 0);
    const ratio = Math.max(forceResidualN/tolN,gapResidualMm/tolU);
    if (ratio>0 && (!governing || ratio>governing.ratio)) governing={id:q.id,nodeId:q.nodeId,ratio};
    return {id:q.id,nodeId:q.nodeId,mode:q.mode,forceResidualN,gapResidualMm,
      stickSlipChanges:activity?.stickSlipChanges??0,
      bearingChanges:activity?.bearingChanges??0,slipReversals:activity?.slipReversals??0,
      issues:contactResiduals(q,tolN,tolU)};
  });
  const trials = reused ? [] : contact.trials ?? [];
  return {id,referenceStep,mechanicalFactor:settings.caseMechanicalFactor,thermalFactor:settings.caseThermalFactor,
    accepted:contact.converged && frame.status!=='UNDEFINED',iterations:contact.substepIterations??contact.iterations,
    ...(contact.substeps?{substeps:contact.substeps}:{}),
    linearSolves:solverStatistics?.linearSolves??0,counts,governing,supports,trials,
    start:reused?'reused':trials[0]?.warm?(trials.length>1?'warm retry':'warm'):'cold'};
}
