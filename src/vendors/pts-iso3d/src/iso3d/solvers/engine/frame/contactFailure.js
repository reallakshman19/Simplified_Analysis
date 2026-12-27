export function contactResiduals(record, forceTolerance, gapTolerance) {
  const issues = [];
  const add = (message, value, unit) => issues.push({ message, value, unit });
  const friction = record.frictionN ?? [];
  const slip = record.slipMm ?? [];
  if (![record.clearanceMm, record.normalReactionN, record.frictionLimitN, ...friction, ...slip].every(Number.isFinite)) {
    return [{ message: 'Nonfinite contact result' }];
  }
  if (!record.active && record.clearanceMm < -gapTolerance) {
    add('Open contact crossed its clearance', -record.clearanceMm, 'mm');
  }
  if (record.active && !record.bilateral && record.normalReactionN < -forceTolerance) {
    add('Contact would need to carry tension', -record.normalReactionN, 'N');
  }
  const closure = Math.abs(record.clearanceMm + (record.normalStiffnessNPerMm == null ? 0 : record.normalReactionN / record.normalStiffnessNPerMm));
  if (record.active && closure > gapTolerance) add('Bearing clearance does not match its normal force', closure, 'mm');
  const slipMagnitude = Math.hypot(...slip);
  if (record.mode === 'STICK' && slipMagnitude > gapTolerance) add('Sticking contact has tangential slip', slipMagnitude, 'mm');
  const excess = Math.hypot(...friction) - record.frictionLimitN;
  if (excess > forceTolerance) {
    add('Friction exceeds its limit by', excess, 'N');
  } else if (record.mode === 'SLIP' && slipMagnitude > gapTolerance) {
    const residual = Math.hypot(...slip.map((value,i)=>friction[i]+record.frictionLimitN*value/slipMagnitude));
    if (residual > forceTolerance) add('Sliding friction imbalance', residual, 'N');
  }
  if (record.reactionSharing === 'INDETERMINATE') {
    issues.push({ message:'Individual contact reactions are indeterminate' });
  }
  return issues;
}

export function describeContactFailure(frame, settings = {}, context = {}) {
  const result = frame?.results;
  if (result?.contactConverged !== false && !context.reason) return null;
  const history=result?.contact?.history;
  const failure=history?.failure;
  const contact = failure ? failure.contact : result?.contact;
  const iterationLimit = settings.contactMaxIterations ?? 80;
  const tolerances = { forceN:settings.contactToleranceN ?? 1e-6, gapMm:settings.contactToleranceMm ?? 1e-7 };
  const nodes = (contact?.records ?? []).flatMap(record => {
    const activity = contact.trialActivity?.[record.id];
    const residuals = contactResiduals(record,tolerances.forceN,tolerances.gapMm);
    if (activity?.bearingChanges > 1) residuals.push({message:'Bearing repeatedly opened and closed'});
    if (activity?.stickSlipChanges > 1) residuals.push({message:'Repeated stick / slip changes'});
    if (activity?.slipReversals > 0) residuals.push({message:'Slip direction reversed between trials'});
    if (!residuals.length) return [];
    const {mode,normal,clearanceMm,normalReactionN,frictionLimitN,frictionGlobalN,slipGlobalMm} = record;
    const previousModes = context.previousModes ?? {};
    const trial = {mode,normal,clearanceMm,normalReactionN,frictionLimitN,frictionGlobalN,slipGlobalMm,
      previousAcceptedMode:Object.hasOwn(previousModes,record.id)?previousModes[record.id]:null, ...activity};
    return residuals.map(issue=>({...issue,nodeId:record.nodeId,contactId:record.id,trial,
      tolerance:issue.unit==='N'?tolerances.forceN:issue.unit==='mm'?tolerances.gapMm:null}));
  });
  const violation = issue => issue.tolerance ? issue.value / issue.tolerance : 0;
  nodes.sort((a,b)=>violation(b)-violation(a) || a.contactId.localeCompare(b.contactId));
  const reason = context.reason || failure?.reason || (contact?.iterations >= iterationLimit
    ? 'Reached the contact iteration limit.' : contact?.warnings?.at(-1) || 'Support contact did not converge.');
  return {
    reason,
    iterations: contact?.iterations ?? null,
    iterationLimit,
    tolerances,
    ...(context.loadStep ? { loadStep:context.loadStep } : {}),
    ...(context.thermalFactor != null ? { thermalFactor:context.thermalFactor } : {}),
    ...(context.lastConvergedStep ? { lastConvergedStep:context.lastConvergedStep } : {}),
    ...(failure?.stage ? {loadStep:(context.loadStep??'STATIC')+' · '+failure.stage.stageId,
      mechanicalFactor:failure.stage.m,thermalFactor:failure.stage.t} : {}),
    ...(failure && history.acceptedSteps ? {lastConvergedStep:'Increment '+history.acceptedSteps,
      lastAccepted:{mechanicalFactor:history.lastAcceptedMechanicalFactor,thermalFactor:history.lastAcceptedThermalFactor}} : {}),
    nodes,
  };
}
