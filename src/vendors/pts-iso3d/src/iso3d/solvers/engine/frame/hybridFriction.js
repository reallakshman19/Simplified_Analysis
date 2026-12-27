import { hasCoupledFriction, resolveContactSpecs } from './contactSpecs.js';
import { contactTrialActivity } from './contactTrialActivity.js';

const COUPLED_LIMIT = 16;

// All trials use the same physical references, linear cache and total budget.
export function withFrictionRecovery(solveTrial) {
  return function solveGeneralContactStep(problem, factorCache = new Map()) {
    const { nodes, settings } = problem;
    const specs = resolveContactSpecs(nodes, settings);
    const max = settings.contactMaxIterations ?? 80;
    const stats = { factorizations: 0, reusedFactorizations: 0, linearSolves: 0 };
    const activity = contactTrialActivity(settings,settings.contactToleranceMm ?? 1e-7);
    const coupled = !settings.frozenContactStates && !settings.modalAnalysis && hasCoupledFriction(specs);
    const pair = coupled && specs.filter(c=>c.frictionCoefficient>0).length === 2;
    const trials = [];
    // One active set per structural solve, shared across warm and cold attempts.
    const compliance = settings.stepCache?.compliance??{};
    if(settings.stepCache)factorCache=settings.stepCache.factors;
    let used = 0;
    function run(project, limit, probe = false, seed = null) {
      const result = solveTrial(problem, { factorCache, specs:[...specs], coupled:project,
        max:limit, stats, probe, activity, seed, compliance });
      used += result.contact.iterations;
      trials.push({ warm:Boolean(seed), method:project?'coupled':'sequential',
        iterations:result.contact.iterations, converged:result.contact.converged });
      return result;
    }
    function finish(result) {
      result.contact.iterations = used;
      if (settings.trackContactTrials) result.contact.trials = trials;
      return result;
    }
    // Keep tiny diagnostic budgets intact. Reserve at least half for cold recovery.
    if (settings.incrementalContact && settings.contactSeed && !settings.frozenContactStates &&
        !settings.modalAnalysis && Number.isInteger(max) && max >= 8) {
      // A single bearing direction usually has a cheap cold start. Reserve
      // longer probes for intersecting contact planes or a refined retry.
      const n=specs[0]?.normal;
      const mixed=n&&specs.some(c=>Math.abs(c.normal.reduce((s,v,i)=>s+v*n[i],0))<1-1e-10);
      const probeLimit=coupled && !pair ? (specs.length>=10 && (mixed||settings.contactRecovery) ? 80 : 5) : 8;
      const limit=mixed&&coupled&&!pair&&specs.length>=10?Math.floor(max/2):Math.min(probeLimit,Math.floor(max/4));
      const warm = run(coupled,limit,true,settings.contactSeed);
      if (warm.contact.converged) return finish(warm);
    }
    const remaining = used ? max-used : max;
    if (!pair || !Number.isInteger(max) || remaining < 2) {
      return finish(run(coupled && !pair,remaining));
    }
    const first = run(true,Math.min(COUPLED_LIMIT,Math.floor(remaining/2)),true);
    if (first.contact.converged) return finish(first);
    const result = run(false,max-used);
    result.contact.warnings.unshift(
      'Coupled friction did not settle in ' + first.contact.iterations + ' iterations. Retried with sequential contact recovery.'
    );
    return finish(result);
  };
}
