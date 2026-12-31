import { resolveContactSpecs } from './solvers/engine/frame/contactSpecs.js';
import { isoContactSourceChanges } from './isoContactSourceReceipt.js';

function lawGroups(specs, include) {
  const groups = new Map();
  for (const c of specs) {
    const mu = include ? c.frictionCoefficient : 0;
    const kt = mu > 0 ? c.tangentialStiffnessNPerMm : null;
    const law = !mu ? 'NONE' : kt == null ? 'IDEAL_COULOMB' : 'ELASTIC_COULOMB';
    const source = kt == null ? null : c.tangentialStiffnessSource ?? 'SUPPORT_INPUT';
    const key = JSON.stringify([mu,kt,source]);
    if (!groups.has(key)) groups.set(key,{law,frictionCoefficient:mu,tangentialStiffnessNPerMm:kt,source,contactIds:[]});
    groups.get(key).contactIds.push(c.id);
  }
  return [...groups.values()];
}

function frameReceipt(raw, settings, specs, stage, path) {
  const frame = stage?.frame?.results ?? raw?.frame?.results ?? raw?.results;
  const failure = raw?.contactFailure;
  const friction = stage?.friction ?? ((raw?.effectiveSettings ?? settings).contactFriction !== false);
  const opts = raw?.effectiveSettings ?? settings;
  const contact = frame?.contact;
  const states = Object.create(null);
  if (contact?.converged) for (const row of contact.records) states[row.mode] = (states[row.mode]??0)+1;
  const thermalFactor = stage?.thermalFactor ?? frame?.caseThermalFactor ?? failure?.thermalFactor ?? null;
  const mechanicalFactor = stage?.mechanicalFactor ?? frame?.caseMechanicalFactor ?? null;
  const parent = stage?.referenceStep ?? null;
  return {
    converged:frame?.contactConverged ?? stage?.contactConverged ?? (failure ? false : null),
    parent, loadStep:stage?.id ?? failure?.loadStep ?? null, thermalFactor, mechanicalFactor,
    loadSequence: stage
      ? (stage.id.startsWith('SUS') ? (mechanicalFactor < 1 || parent ? 'SUSTAINED_RAMP' : 'SUSTAINED_WEIGHT_AND_PRESSURE_TOGETHER')
        : /^(COOL|REVERSE)/.test(stage.id) ? 'COOL_FROM_PREVIOUS_STEP' : 'HEAT_FROM_PREVIOUS_STEP')
      : path ? 'BLOCKED_HISTORY' : 'INDEPENDENT_CASE',
    slipReference: !friction ? 'NONE' : parent ? 'PREVIOUS_ACCEPTED_STEP' : 'INITIAL_CONTACT_REFERENCE',
    iterations:contact?.iterations ?? failure?.iterations ?? stage?.iterations ?? null,
    tolerances:failure?.tolerances ?? {forceN:opts.contactToleranceN??1e-6,gapMm:opts.contactToleranceMm??1e-7},
    iterationLimit:failure?.iterationLimit ?? opts.contactMaxIterations ?? 80,
    laws:lawGroups(specs,friction), states, ...(failure ? {failure} : {}),
  };
}

/** Receipt from the adopted stages and the compiled input used by the isolated solve. */
export function summarizeIsoContactRun(doc,geometry,settings,out,basis,staticFailure) {
  let specs;
  try { specs = resolveContactSpecs(geometry.nodes,{...settings,contactFriction:true}); }
  catch { return {basis,friction:settings.contactFriction!==false,invalidContacts:true}; }
  const r = out.results ?? {};
  const paths = (out.contactHistories ?? (out.stages ? [{from:'SUS',to:out.checkpoints?.at(-1)??'OPE',stages:out.stages,attempts:out.attempts,convergence:out.results?.convergence,failure:out.failure}] : []))
    .map(({from,to,stages,attempts,convergence,failure}) => ({
      from,to,attempts,convergence,stages:stages.map(({transitions,warnings,...stage})=>stage),failure,
    }));
  const stageFor = id => paths.find(path=>path.to === id)?.stages.find(s=>s.id === id)
    ?? paths.flatMap(path=>path.stages).find(stage=>stage.id === id);
  const cases = Object.fromEntries(Object.entries(r.cases??{}).map(([id,row]) =>
    [id,frameReceipt(row,settings,specs,stageFor(id),paths.find(path=>path.to===id))]));
  for (const step of r.steps ?? []) {
    cases[step.id] = frameReceipt({...step,...(step.frame?.results?.contactConverged ? {} : {contactFailure:out.failure})},
      settings,specs,stageFor(step.id));
  }
  for (const {id,from,to,reason} of Object.values(out.isoCaseDefinitions ?? {})) {
    if (from) cases[id] = {from,to,converged:null,reason:reason??r.ranges?.[id]?.warnings?.join(' ')??null};
    else if (!cases[id]) cases[id] = {converged:null,reason};
  }
  if (r.contact || staticFailure) cases.STATIC = frameReceipt({...out,contactFailure:staticFailure},settings,specs);
  return {
    basis, friction:settings.contactFriction!==false,
    contacts:specs.map(c=>({
      id:c.id,nodeId:c.nodeId,axis:c.axis,sign:c.sign,normal:c.normal,gapMm:c.gapMm,settlementMm:c.settlementMm,
      initialReferenceMm:c.referenceDisplacementMm,frictionCoefficient:c.frictionCoefficient,
      normalStiffnessNPerMm:c.normalStiffnessNPerMm,tangentialStiffnessNPerMm:c.tangentialStiffnessNPerMm,
      tangentialStiffnessSource:c.tangentialStiffnessNPerMm==null?null:c.tangentialStiffnessSource??'SUPPORT_INPUT',
      bilateral:c.bilateral===true,
    })),
    sourceMappingChanges:isoContactSourceChanges(doc,specs,geometry.nodes),
    paths,cases,
  };
}
