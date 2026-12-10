import { SOLVER_STATUS, worstStatus } from '../validation/qualificationRouter.js';
import { wrapSolverResult } from './contract.js';

export function createEngineRunner(registry, validator) {
  function runSolver(methodId, rawInput = {}, options = {}) {
    const desc = registry.getSolver(methodId);
    if (!desc) {
      return wrapSolverResult({
        moduleId: methodId || 'unknown',
        methodId: methodId || 'UNKNOWN',
        status: SOLVER_STATUS.UNSUPPORTED_GEOMETRY,
        diagnostics: [{ code: 'UNKNOWN_SOLVER_METHOD', severity: 'ERROR', message: `Solver '${methodId}' is not registered.` }],
      });
    }

    let projected;
    try{projected=typeof desc.inputProjector==='function'?desc.inputProjector(rawInput,options):rawInput;}
    catch(error){return wrapSolverResult({moduleId:desc.moduleId||desc.id,methodId:desc.methodId||desc.id,status:SOLVER_STATUS.UNDEFINED,warnings:[error.message],diagnostics:[{code:'MODEL_PROJECTION_ERROR',severity:'WARNING',message:error.message}]});}
    const pre = validator.evaluate(desc.preRules || [], projected, desc.inlinePreChecks || []);

    if (pre.blocked && options.forceRun !== true) {
      const hasMissing = pre.diagnostics.some((d) => String(d.code).includes('MISSING'));
      return wrapSolverResult({
        moduleId: desc.moduleId || desc.id,
        methodId: desc.methodId || desc.id,
        version: desc.version,
        engineeringLevel: desc.engineeringLevel,
        unitSystem: desc.unitContract,
        status: hasMissing ? SOLVER_STATUS.MISSING_DATA : SOLVER_STATUS.NOT_QUALIFIED,
        inputsSummary: projected?.summary || {},
        results: desc.emptyResult ? desc.emptyResult(projected) : {},
        validation: { pre, post: { ok: false, blocked: false, diagnostics: [] } },
      });
    }

    let out;
    try { out=desc.solve(projected,options)||{}; } catch(err){return wrapSolverResult({moduleId:desc.moduleId||desc.id,methodId:desc.methodId||desc.id,status:SOLVER_STATUS.UNDEFINED,warnings:[err.message],results:{},validation:{pre,post:{ok:false,blocked:false,diagnostics:[]}}});}
    const postCtx = {
      ...projected,
      result: out.results ?? out,
      workDone: out.strainEnergyNmm ?? out.workDone,
      liftoff: out.liftoff,
      loadScale: out.loadScale,
    };
    const post = validator.evaluate(desc.postRules || [], postCtx, desc.inlinePostChecks || []);
    const status = worstStatus([out.status, pre.blocked ? SOLVER_STATUS.NOT_QUALIFIED : null, post.blocked ? SOLVER_STATUS.FAILED : null], SOLVER_STATUS.CALCULATED);

    return wrapSolverResult({
      moduleId: desc.moduleId || desc.id,
      methodId: out.methodId || desc.methodId || desc.id,
      version: desc.version,
      engineeringLevel: out.engineeringLevel || desc.engineeringLevel,
      unitSystem: out.unitSystem || desc.unitContract,
      status,
      inputsSummary: out.inputsSummary || projected?.summary || {},
      results: out.results ?? out,
      formulaIds: out.formulaIds || desc.formulaIds || [],
      formulaTrace: out.formulaTrace || [],
      residualMetrics: out.residualMetrics || null,
      strainEnergyNmm:out.strainEnergyNmm??out.results?.strainEnergyNmm??null,workDone:out.workDone??null,loadScale:out.loadScale??null,
      validation: { pre, post },
      warnings: out.warnings || [],
      diagnostics: out.diagnostics || [],
      assumptions: out.assumptions || desc.assumptions || [],
      meta: out.meta || {},
    });
  }

  return { runSolver };
}
