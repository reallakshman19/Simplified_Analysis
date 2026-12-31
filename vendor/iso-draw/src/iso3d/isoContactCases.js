import { describeContactFailure } from './solvers/engine/frame/contactFailure.js';
import { isoSustainedContactSettings } from './isoContactControls.js';
import { settingsFor } from './solvers/engine/frame/caseExecution.js';

function contactStage(definition, factor = definition.category === 'SUSTAINED' ? 0 : 1) {
  return { ...definition, settings: { ...definition.settings, caseThermalFactor: factor, caseMechanicalFactor: 1 } };
}

function operatingHistory(engine, geometry, baseSettings, componentRows, [cold, hot], increments, reverse = null) {
  const targets = [[hot.id,1]];
  if (reverse != null) targets.push(['COOL',0],['REVERSE',reverse],['REHEAT',1]);
  const hotSteps = targets.flatMap(([id,to],index)=>{
    const from = targets[index-1]?.[1] ?? 0;
    return Array.from({length:increments},(_,i)=>{
      const end = i+1 === increments;
      return contactStage({...hot,id:end?id:id+'@'+(i+1)+'/'+increments},end?to:from+(to-from)*(i+1)/increments);
    });
  });
  const initial = contactStage({...cold,settings:{...cold.settings,...isoSustainedContactSettings(baseSettings)}});
  const steps = [initial, ...hotSteps];
  const adaptive = { thermal:baseSettings.contactThermalSteps == null, sustained:baseSettings.contactRampSustained === true,
    refine:baseSettings.contactRecovery,cycle:reverse!=null };
  const run = engine.runSolver('contact-history', { geometry, baseSettings, steps, adaptive }, { assets: { componentRows } });
  const rows = run.results?.steps ?? [];
  const accepted = rows.findIndex(step=>step.id===run.results?.lastConvergedStep);
  const failed = rows[accepted+1];
  const factors = run.results?.stageFactors ?? [];
  const definition = i => rows[i].id.split('@')[0] === cold.id ? initial : hot;
  const failedStep = failed && definition(accepted+1);
  const failure = failed && describeContactFailure(failed.frame, settingsFor(baseSettings, failedStep), {
    loadStep:failed.id,
    thermalFactor:factors[accepted+1].thermalFactor,
    lastConvergedStep:run.results?.lastConvergedStep,
    previousModes:Object.fromEntries((rows[accepted]?.transitions??[]).map(r=>[r.id,r.to])),
    reason:failed.warnings?.join(' '),
  });
  const stages = rows.map(({id,status,referenceStep,transitions,warnings,frame}, i) => ({
    id,status,referenceStep,transitions,warnings,...factors[i],
    friction:settingsFor(baseSettings,definition(i)).contactFriction!==false,
    iterations:frame?.results?.contact?.iterations??null, contactConverged:frame?.results?.contactConverged??null,
  }));
  const attempts = run.results?.attempts ?? [];
  if (failure) {
    failure.mechanicalFactor = factors[accepted+1].mechanicalFactor;
    failure.lastAccepted = factors[accepted] ?? null;
    const trial=failed.frame?.results?.contact?.substeps?.at(-1);
    if(trial)failure.thermalFactor=trial.factor;
    const stop = attempts.at(-1)?.stop;
    if (stop) failure.reason += ' Adaptive stepping stopped at the '+stop+'.';
  }
  return { ...run, checkpoints:[cold.id,...targets.map(([id])=>id)], increments:stages.filter(s=>s.thermalFactor>0).length, stages, attempts,
    lastThermalFactor:stages[accepted]?.thermalFactor ?? 0, failure };
}

export function runIsoContactHistory(engine, geometry, baseSettings, componentRows, definitions, reverse = null) {
  const increments = baseSettings.contactThermalSteps ?? 1;
  return operatingHistory(engine, geometry, baseSettings, componentRows, definitions, increments, reverse);
}

// Each operating profile starts from its own sustained basis. HYD is a separate static case.
export function isoHistoryCaseFrames(engine, geometry, baseSettings, componentRows, cases, sustainedForOpe2) {
  const byId = new Map(cases.map(c => [c.id, c]));
  const frames = {}, histories = [];
  for (const [from, to] of [['SUS', 'OPE1'], [sustainedForOpe2, 'OPE2']]) {
    const cold = byId.get(from), hot = byId.get(to);
    if (!cold || !hot) continue;
    const history = runIsoContactHistory(engine, geometry, baseSettings, componentRows, [cold, hot]);
    const { steps = [], lastConvergedStep } = history.results ?? {};
    histories.push({ from, to, status: history.status, methodId: history.methodId, lastConvergedStep,
      attempts:history.attempts, convergence:history.results?.convergence??[], failure:history.failure??null,
      warnings: history.warnings, stages: history.stages });
    for (const id of [from, to]) {
      if (Object.hasOwn(frames, id)) continue;
      const step = steps.find(s => s.id === id);
      frames[id] = step?.frame?.results?.contactConverged
        ? { frame: step.frame }
        : { reason: step?.warnings?.join(' ') || `Contact history did not reach a converged ${id} state.`, contactFailure:history.failure??null };
    }
  }
  return { frames, histories };
}
