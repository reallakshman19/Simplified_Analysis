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
import { supportLoadOptionsOf, pressureMPaOf } from './supportLoadOptions.js';
import { cancelBackgroundSupportLoads, startBackgroundSupportLoads } from './backgroundSupportLoads.js';
import { cancelNozzleRun, startNozzleChecks } from './backgroundNozzleChecks.js';
import { cancelFlangeRun, startFlangeChecks } from './backgroundFlangeChecks.js';
import { CALC_METHODS, isLumpedMethod, isCodeStressMethod, applyForceConventionToLegs, runLumpedMethodFor3DCalc } from '../../core/solvers/gc3d/calcMethods.js';
import { startCodeStress, codeStressOf, cancelCodeStressRun } from './codeStressRun.js';
import { solveByTopologyRouterSync } from '../../core/solvers/routing/solveByTopologyRouter.js';
import { create3DSimplifiedReport } from '../reporting/create3DSimplifiedReport.js';

export { lastBackgroundRun } from './backgroundSupportLoads.js';
export { lastNozzleRun } from './backgroundNozzleChecks.js';
export { lastFlangeRun } from './backgroundFlangeChecks.js';
export { lastCodeStressRun } from './codeStressRun.js';

let paused = 0;

/** Run fn with runAnalysis paused; the caller runs once afterwards. */
export function withRunsPaused(fn) {
  paused += 1;
  try { return fn(); } finally { paused -= 1; }
}

function cancelWorkers() {
  cancelBackgroundSupportLoads();
  cancelNozzleRun();
  cancelFlangeRun();
  cancelCodeStressRun();
}

function emptyResults() {
  return {
    overallResult: null, legResults: [], nodeResults: [], criticalNode: null, lumpedResult: null, solverDiagnostics: [],
    nozzleChecks: null, codeStress: null, flangeChecks: null, modesResult: null, supportLoads: null,
  };
}

export function createRunAnalysis(set, get) {
  return function runAnalysis({ previewOnly = false, manual = false } = {}) {
    if (paused > 0) return;
    cancelWorkers();
    const revision = (get().analysisRevision || 0) + 1;
    get().clearLog();
    set({
      ...(previewOnly || manual ? emptyResults() : { supportLoads: null }),
      analysisRevision: revision,
      backgroundRun: null,
      importPreview: previewOnly || (manual && get().importPreview),
      runActivity: previewOnly ? null : { revision, status: 'running' },
    });
    if (previewOnly || manual) useAppStore.getState().markResultsStale();
    if (previewOnly) return;

    const finish = () => {
      if (get().analysisRevision !== revision) return;
      try {
        set({ importPreview: false });
        executeAnalysis(revision);
        if (get().analysisRevision === revision) set({ runActivity: { revision, status: 'done' } });
      } catch (error) {
        if (get().analysisRevision !== revision) return;
        cancelWorkers();
        set({
          ...emptyResults(),
          overallResult: 'ERROR',
          backgroundRun: null,
          runActivity: { revision, status: 'failed', message: error?.message || String(error) },
        });
        useAppStore.getState().markResultsStale();
      }
    };
    // Give the toolbar and Results time to paint before running the synchronous calculations.
    // Edits continue to run synchronously, and a newer revision supersedes a queued manual run.
    if (manual && typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => requestAnimationFrame(finish));
    } else {
      finish();
    }
  };

  function executeAnalysis(revision) {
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
    const model = hasGeometry ? build3DSimplifiedModelContract({ nodes, segments, fittingData, params, verticalAxis, source: '3d-analysis-store' }) : null;
    const validation = model ? validate3DSimplifiedModelContract(model) : null;
    // A completed stress check still needs a valid model before it can report a pass.
    const modelBlocksResult = (result.status === 'PASSED' && validation?.status !== 'READY') ||
        (['SCREENING_ONLY', 'BRANCH_SCREENING_ONLY'].includes(result.status) && validation?.status === 'BLOCKED');
    const res = result.results || {};

    // Vessel nozzle checks at anchors marked as nozzles (step 4). With the frame load basis
    // (S3b) they run in the background and land later through settle().
    let shown = null;
    let supportLoads = null;
    const settle = (nozzle) => {
      const diagnostics = [...importDiagnostics, ...(result.diagnostics || []), ...nozzle.diagnostics];
      // A nozzle that exceeds fails the calculation, as in the former 3D Solver.
      const status = nozzle.status === 'FAIL' ? 'FAILED' : modelBlocksResult ? 'NOT_QUALIFIED' : result.status;
      shown = { nozzle, status, diagnostics };
      set({ nozzleChecks: nozzle.checks.length ? nozzle.checks : null, overallResult: hasGeometry ? status : null, solverDiagnostics: hasGeometry ? diagnostics : [] });
    };
    const publish = () => {
      const { nozzle, status, diagnostics } = shown;
      const nozzleResult = nozzle.checks.length ? { nozzleChecks: nozzle.checks, nozzleStatus: nozzle.status } : {};
      const report = create3DSimplifiedReport({
        model, supportLoads, validation, gc3dStatus: status, gc3dDiagnostics: diagnostics,
        calcMethod: { id: calcMethod, label: CALC_METHODS.find((m) => m.id === calcMethod)?.label, short: CALC_METHODS.find((m) => m.id === calcMethod)?.short, forceConvention },
        nozzleChecks: nozzle.checks,
        codeStress: isCodeStressMethod(calcMethod) ? get().codeStress : null,
        summary: build3DSimplifiedModelSummary(model), propertySummary: build3DSimplifiedPropertySummary(model),
      });
      publishActiveReportContext({
        title: '3D Simplified Calculation', moduleId: '3d-guided-cantilever',
        input: { ...payload, model },
        result: {
          ...result, ...nozzleResult, status, results: { ...res, overallResult: status },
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
    settle(hasGeometry
      ? startNozzleChecks({
        nodes, segments, params, legResults: res.legResults || [], lumped: lumped ? lumpedResult : null,
        basis: get().nozzleLoadBasis, model, verticalAxis, weightDefaults: get().weightDefaults, pressure_MPa: pressureMPaOf(get().loadCases), elbows: get().loadCases?.elbows ?? 'ARCS',
        current: () => get().analysisRevision === revision,
        onDone: (nozzle) => { settle(nozzle); if (supportLoads) publish(); },
      })
      : { checks: [], diagnostics: [], status: null });

    set({
        activeSolver: selectedSolver,
        lumpedResult: hasGeometry ? lumpedResult : null,
        legResults: res.legResults || [],
        nodeResults: res.nodeResults || [],
        criticalNode: res.criticalNode || null,
        debugLog: [...get().debugLog, ...(res.debugLog || [])]
    });
    startFlangeChecks({ get, set, revision, model }); // S8a: in the worker; lands in flangeChecks
    // Stress method "B31.3 code stress": the load-case solve, shared with Load cases (PCD) support loads.
    const sharesLoads = startCodeStress({ get, set, revision, model, onDone: () => { if (supportLoads) publish(); } });
    if (!model) {
      useAppStore.getState().markResultsStale();
      return;
    }
    const supportLoadOptions = supportLoadOptionsOf(get());
    const publishLoads = (loads) => {
      supportLoads = loads;
      if (sharesLoads) set({ codeStress: codeStressOf(loads, segments) });
      publish();
      set({ supportLoads: loads });
    };
    publishLoads(solveSupportLoadsCached(model, supportLoadOptions));
    startBackgroundSupportLoads({ get, set, revision, model, options: supportLoadOptions, shown: supportLoads, publish: publishLoads });
  }
}
