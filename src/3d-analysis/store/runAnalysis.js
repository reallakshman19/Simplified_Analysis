/**
 * The 3D Calc run (step S1 of docs/PLAN_3D_ONE_TAB_2026-12-10.md), moved out of AnalysisStore.js.
 *
 * Every edit calls runAnalysis once. `analysisRevision` counts the runs, so a test can
 * prove one run per edit. A caller that makes several edits in a row (opening an old project)
 * pauses runs with withRunsPaused and runs once at the end.
 */
import { useAppStore } from '../../store/appStore.js';
import { publishActiveReportContext } from '../../reporting/publishActiveReportContext.js';
import { build3DSimplifiedModelContract, validate3DSimplifiedModelContract, build3DSimplifiedModelSummary, build3DSimplifiedPropertySummary } from '../model/3dSimplifiedModelContract.js';
import { solveSupportLoadsCached } from '../solvers/supportLoadCache.js';
import { cancelBackgroundSupportLoads, startBackgroundSupportLoads } from './backgroundSupportLoads.js';
import { runNozzleChecks } from '../../core/solvers/gc3d/nozzleCheck.js';
import { CALC_METHODS, isLumpedMethod, applyForceConventionToLegs, runLumpedMethodFor3DCalc } from '../../core/solvers/gc3d/calcMethods.js';
import { solveByTopologyRouterSync } from '../../core/solvers/routing/solveByTopologyRouter.js';
import { create3DSimplifiedReport } from '../reporting/create3DSimplifiedReport.js';

export { lastBackgroundRun } from './backgroundSupportLoads.js';

let paused = 0;

/** Run fn with runAnalysis paused; the caller runs once afterwards. */
export function withRunsPaused(fn) {
  paused += 1;
  try { return fn(); } finally { paused -= 1; }
}

export function createRunAnalysis(set, get) {
  return function runAnalysis() {
    if (paused > 0) return;
    cancelBackgroundSupportLoads();
    const revision = (get().analysisRevision || 0) + 1;
    set({ analysisRevision: revision, backgroundRun: null });
    get().clearLog();
    const { nodes, segments, params, includeSIF, fittingData, importDiagnostics, expansionRule, calcMethod, forceConvention, ignoreShortDrops, frictionFactor, verticalAxis } = get();
    const resolvedSettings = useAppStore.getState().getResolvedEngineeringSettings();
    const lumped = isLumpedMethod(calcMethod);
    // Per-leg short-drop option: only sent when on, so default payloads stay as before.
    const shortDropParams = !lumped && ignoreShortDrops ? { ignoreShortDrops: true, verticalAxis } : {};

    const payload = JSON.parse(JSON.stringify({
        nodes,
        segments,
        params: { ...params, expansionRule, ...shortDropParams },
        fittingData,
        includeSIF,
        shortDropLimit_ft: resolvedSettings.shortDropLimit_ft,
        pipeDataSource: resolvedSettings.pipeDataSource,
        materialDataSource: resolvedSettings.materialDataSource,
    }));

    let result;
    let lumpedResult = null;
    if (lumped) {
      lumpedResult = runLumpedMethodFor3DCalc({ nodes, segments }, {
        params, methodId: calcMethod, forceConvention, frictionFactor, ignoreShortDrops,
        shortDropLimit_ft: resolvedSettings.shortDropLimit_ft,
      });
      result = {
        ...lumpedResult, calcMethod, forceConvention,
        results: { legResults: [], nodeResults: [], criticalNode: null, overallResult: lumpedResult.status },
        routing: { selectedSolver: get().activeSolver },
      };
    } else {
      result = solveByTopologyRouterSync(payload);
      if (result.results?.legResults) {
        result = { ...result, calcMethod, forceConvention, results: { ...result.results, legResults: applyForceConventionToLegs(result.results.legResults, forceConvention) } };
      }
    }
    const selectedSolver = result.routing?.selectedSolver === 'BRANCH_SCREENING' ? 'BRANCH_SCREENING' : 'GC3D';
    const hasGeometry = segments.length > 0 && Object.keys(nodes).length > 0;
    // Vessel nozzle checks at anchors marked as nozzles, with the chosen method's loads (step 4).
    const nozzle = hasGeometry
      ? runNozzleChecks({ nodes, segments, params, legResults: result.results?.legResults || [], lumped: lumped ? lumpedResult : null })
      : { checks: [], diagnostics: [], status: null };
    if (nozzle.checks.length) result = { ...result, nozzleChecks: nozzle.checks, nozzleStatus: nozzle.status };
    const diagnostics = [...importDiagnostics, ...(result.diagnostics || []), ...nozzle.diagnostics];
    const model = hasGeometry ? build3DSimplifiedModelContract({ nodes, segments, fittingData, params, source: '3d-analysis-store' }) : null;
    const validation = model ? validate3DSimplifiedModelContract(model) : null;
    // A completed stress check still needs a valid model before it can report a pass.
    const modelBlocksResult = (result.status === 'PASSED' && validation?.status !== 'READY') ||
        (['SCREENING_ONLY', 'BRANCH_SCREENING_ONLY'].includes(result.status) && validation?.status === 'BLOCKED');
    // A nozzle that exceeds fails the calculation, as in the former 3D Solver.
    const status = nozzle.status === 'FAIL' ? 'FAILED' : modelBlocksResult ? 'NOT_QUALIFIED' : result.status;

    const res = result.results || {};
    set({
        activeSolver: selectedSolver,
        lumpedResult: hasGeometry ? lumpedResult : null,
        nozzleChecks: nozzle.checks.length ? nozzle.checks : null,
        legResults: res.legResults || [],
        nodeResults: res.nodeResults || [],
        criticalNode: res.criticalNode || null,
        overallResult: hasGeometry ? status : null,
        solverDiagnostics: hasGeometry ? diagnostics : [],
        debugLog: [...get().debugLog, ...(res.debugLog || [])]
    });
    if (!model) {
      useAppStore.getState().markResultsStale();
      return;
    }
    const supportLoadOptions = { method: get().supportLoadMethod, verticalAxis: get().verticalAxis, weightDefaults: get().weightDefaults };
    const publish = (supportLoads) => {
      const report = create3DSimplifiedReport({
        model, supportLoads, validation, gc3dStatus: status, gc3dDiagnostics: diagnostics,
        calcMethod: { id: calcMethod, label: CALC_METHODS.find((m) => m.id === calcMethod)?.label, short: CALC_METHODS.find((m) => m.id === calcMethod)?.short, forceConvention },
        nozzleChecks: nozzle.checks,
        summary: build3DSimplifiedModelSummary(model), propertySummary: build3DSimplifiedPropertySummary(model),
      });
      publishActiveReportContext({
        title: '3D Simplified Calculation', moduleId: '3d-guided-cantilever',
        input: { ...payload, model },
        result: {
          ...result, status, results: { ...res, overallResult: status },
          engineeringDataSource: {
            pipeDataSource: resolvedSettings.pipeDataSource,
            materialDataSource: resolvedSettings.materialDataSource,
            pipeSections: model.segments.map(({ id, provenance }) => ({ segmentId: id, source: provenance?.pipeSectionSource ?? null })),
          },
          formulaIds: [...new Set([...(result.formulaIds || []), ...report.formulaIds])], report, supportLoads,
          warnings: [...(result.warnings || []), ...(supportLoads.warnings || [])], diagnostics: report.diagnostics,
        },
      });
    };
    const supportLoads = solveSupportLoadsCached(model, supportLoadOptions);
    publish(supportLoads);
    startBackgroundSupportLoads({ get, set, revision, model, options: supportLoadOptions, shown: supportLoads, publish });
  };
}
