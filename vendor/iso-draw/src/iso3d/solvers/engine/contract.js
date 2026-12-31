import { ENGINEERING_LEVEL, SOLVER_STATUS, worstStatus } from '../validation/qualificationRouter.js';

export const ENGINE_RESULT_SCHEMA = 'pipetools-solver-result/v2';

export function wrapSolverResult({
  moduleId = 'unknown-solver',
  methodId = 'UNKNOWN',
  version = '1.0.0',
  engineeringLevel = ENGINEERING_LEVEL.SCREENING,
  unitSystem = {},
  status = SOLVER_STATUS.CALCULATED,
  inputsSummary = {},
  results = {},
  formulaIds = [],
  formulaTrace = [],
  residualMetrics = null,
  strainEnergyNmm = null, workDone = null, loadScale = null,
  validation = null,
  warnings = [],
  diagnostics = [],
  assumptions = [],
  meta = {},
} = {}) {
  const preDiags = validation?.pre?.diagnostics || [];
  const postDiags = validation?.post?.diagnostics || [];
  const allDiags = dedupeDiags([...preDiags, ...diagnostics, ...postDiags]);
  let derivedStatus = status;
  if (validation?.pre?.blocked && status !== SOLVER_STATUS.MISSING_DATA) derivedStatus = SOLVER_STATUS.NOT_QUALIFIED;
  else if (!validation?.pre?.blocked && validation?.post?.blocked) derivedStatus = SOLVER_STATUS.FAILED;
  const finalStatus = worstStatus([derivedStatus], SOLVER_STATUS.CALCULATED);
  const allWarnings = [...new Set([
    ...warnings,
    ...allDiags.filter((d) => d.severity === 'WARNING').map((d) => d.message),
  ])];

  return {
    schemaVersion: ENGINE_RESULT_SCHEMA,
    moduleId,
    methodId,
    version,
    engineeringLevel,
    unitSystem,
    status: finalStatus,
    isQualified: finalStatus === SOLVER_STATUS.PASSED || finalStatus === SOLVER_STATUS.CALCULATED,
    inputsSummary,
    results,
    formulaIds: [...new Set(formulaIds)],
    formulaTrace,
    residualMetrics,strainEnergyNmm,workDone,loadScale,
    validation: validation || { pre: { ok: true, diagnostics: [] }, post: { ok: true, diagnostics: [] } },
    diagnostics: allDiags,
    warnings: allWarnings,
    assumptions,
    meta,
  };
}

function dedupeDiags(list) {
  const out = [];
  const seen = new Set();
  for (const d of list) {
    if (!d) continue;
    const key = `${d.code || ''}|${d.entityId || ''}|${d.message || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(d);
  }
  return out;
}
