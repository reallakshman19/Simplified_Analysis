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
import { cancelNozzleRun, checkNozzlesWithFrame, startNozzleChecks } from './backgroundNozzleChecks.js';
import { cancelFlangeRun, flangeIdsOf, flangeScreenOptionsOf, startFlangeChecks } from './backgroundFlangeChecks.js';
import { CALC_METHODS, isLumpedMethod, isCodeStressMethod, applyForceConventionToLegs, runLumpedMethodFor3DCalc } from '../../core/solvers/gc3d/calcMethods.js';
import { startCodeStress, codeStressOf, cancelCodeStressRun } from './codeStressRun.js';
import { solveByTopologyRouterSync } from '../../core/solvers/routing/solveByTopologyRouter.js';
import { beginViewRun, completeViewRun, isCurrentViewRun } from '../professional/runStatus.js';
import { viewNow } from '../view/viewClock.js';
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

export function createRunAnalysis(set, get) {
  return function runAnalysis() {
    if (paused > 0) return;
    cancelBackgroundSupportLoads();
    cancelNozzleRun();
    cancelFlangeRun();
    cancelCodeStressRun();
    const state = get();
    const revision = (state.analysisRevision || 0) + 1;
    if (state.compatibility?.mode === 'preview') {
      set({
        analysisRevision: revision, viewRun: null, overallResult: null, solverDiagnostics: [], legResults: [], nodeResults: [], criticalNode: null, lumpedResult: null,
        backgroundRun: null, viewSupportLoads: null, codeStress: null, equipmentLoads: null, flangeChecks: null, nozzleChecks: null, modesResult: null,
      });
      useAppStore.getState().markResultsStale();
      return;
    }
    const viewRun = beginViewRun({ ...state, analysisRevision: revision }, viewNow());
    const current = () => isCurrentViewRun(viewRun, get());
    set({ analysisRevision: revision, backgroundRun: null, viewSupportLoads: null, codeStress: null, nozzleChecks: null, flangeChecks: null, equipmentLoads: null, viewRun });
    if (!current()) return;
    get().clearLog();
    const { nodes, segments, params, includeSIF, fittingData, importDiagnostics, expansionRule, calcMethod, forceConvention, ignoreShortDrops, frictionFactor, verticalAxis } = state;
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
        params, methodId: calcMethod, forceConvention, frictionFactor: state.loadCases?.includeFriction === false ? 0 : frictionFactor, ignoreShortDrops,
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
    const supportLoadOptions = supportLoadOptionsOf(state);
    const usesLoadCases = supportLoadOptions.method === 'LOAD_CASES_PCD';
    const sharesStress = usesLoadCases && isCodeStressMethod(calcMethod);
    const sharesNozzle = usesLoadCases && state.nozzleLoadBasis === 'LOAD_CASES_PCD';
    const flangeIds = flangeIdsOf(model);
    const sharesFlange = usesLoadCases && state.flangeCheck?.basis === 'LOAD_CASES_PCD' && flangeIds.length > 0;
    if (sharesFlange) supportLoadOptions.flange = { ...flangeScreenOptionsOf(state), ids: flangeIds };
    const hasEquipment = usesLoadCases && state.equipmentConfig?.connections.length > 0;
    if (hasEquipment) supportLoadOptions.equipment = state.equipmentConfig;
    const nozzleInputs = {
      nodes, segments, params, legResults: res.legResults || [], lumped: lumpedResult,
      pressure_MPa: pressureMPaOf(state.loadCases),
    };

    // Vessel nozzle checks at anchors marked as nozzles (step 4). With the frame load basis
    // (S3b) they run in the background and land later through settle().
    let shown = null;
    let supportLoads = null;
    const settle = (nozzle) => {
      const diagnostics = [...importDiagnostics, ...(result.diagnostics || []), ...nozzle.diagnostics];
      // A nozzle that exceeds fails the calculation, as in the former 3D Solver.
      const status = nozzle.status === 'FAIL' ? 'FAILED' : modelBlocksResult ? 'NOT_QUALIFIED' : result.status;
      shown = { nozzle, status, diagnostics };
      return { nozzleChecks: nozzle.checks.length ? nozzle.checks : null, overallResult: hasGeometry ? status : null, solverDiagnostics: hasGeometry ? diagnostics : [] };
    };
    const publish = (results = {}) => {
      if (!current()) return;
      const equipmentLoads = results.equipmentLoads ?? get().equipmentLoads;
      const { nozzle } = shown;
      let { status, diagnostics } = shown;
      if (equipmentLoads?.status === 'FAILED') {
        status = 'FAILED';
        diagnostics = [...diagnostics, { severity: 'ERROR', code: 'EQUIPMENT_LOAD_CHECK_EXCEEDED', message: 'An equipment connection exceeded a screening limit.', data: {} }];
        results = { ...results, overallResult: status, solverDiagnostics: diagnostics };
      }
      set(s => ({ ...results, viewRun: completeViewRun(s.viewRun, { ...s, ...results }, viewNow()) }));
      if (!current()) return;
      const nozzleResult = nozzle.checks.length ? { nozzleChecks: nozzle.checks, nozzleStatus: nozzle.status } : {};
      const report = create3DSimplifiedReport({
        model, supportLoads, validation, gc3dStatus: status, gc3dDiagnostics: diagnostics,
        calcMethod: { id: calcMethod, label: CALC_METHODS.find((m) => m.id === calcMethod)?.label, short: CALC_METHODS.find((m) => m.id === calcMethod)?.short, forceConvention },
        nozzleChecks: nozzle.checks,
        equipmentLoads,
        codeStress: isCodeStressMethod(calcMethod) ? get().codeStress : null,
        summary: build3DSimplifiedModelSummary(model), propertySummary: build3DSimplifiedPropertySummary(model),
      });
      publishActiveReportContext({
        title: '3D Simplified Calculation', moduleId: '3d-guided-cantilever',
        input: { ...payload, model, ...(state.loadCases?.includeFriction === false ? { includeFriction: false } : {}), ...(hasEquipment ? { equipmentConfig: state.equipmentConfig } : {}) },
        result: {
          ...result, ...nozzleResult, ...(equipmentLoads ? { equipmentLoads } : {}), status, results: { ...res, overallResult: status },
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
    const runNozzle = (shared) => startNozzleChecks({
      ...nozzleInputs, basis: state.nozzleLoadBasis, model, verticalAxis, weightDefaults: state.weightDefaults, elbows: state.loadCases?.elbows ?? 'ARCS',
      includeFriction: state.loadCases?.includeFriction,
      current, shared, onDone: (nozzle) => publish(settle(nozzle)),
    });
    if (!current()) return;
    set(settle(hasGeometry ? runNozzle(sharesNozzle) : { checks: [], diagnostics: [], status: null }));

    set({
        activeSolver: selectedSolver,
        lumpedResult: hasGeometry ? lumpedResult : null,
        legResults: res.legResults || [],
        nodeResults: res.nodeResults || [],
        criticalNode: res.criticalNode || null,
        debugLog: [...get().debugLog, ...(res.debugLog || [])]
    });
    if (!current()) return;
    if (!model) {
      useAppStore.getState().markResultsStale();
      return;
    }
    startFlangeChecks({ state, set, current, model, shared: sharesFlange });
    if (!current()) return;
    if (!sharesStress) startCodeStress({ state, set, current, model, onDone: () => publish() });
    if (!current()) return;
    const publishLoads = (loads, run) => {
      supportLoads = loads;
      const patch = { ...run, viewSupportLoads: loads };
      if (sharesStress) patch.codeStress = codeStressOf(loads, segments);
      if (!loads.pending && hasEquipment) {
        patch.equipmentLoads = { ...(loads.equipmentLoads ?? {
          status: 'UNDEFINED', basis: 'Beam-element FEA (PCD)', connections: {}, caseDiagnostics: [],
          warnings: [run?.backgroundRun?.message ?? 'The solved frame did not supply equipment loads.'],
        }), revision };
      }
      if (!loads.pending && sharesNozzle) {
        const loadCases = loads.loadCases;
        if (loadCases?.failedCaseId === 'OCC') {
          // The nozzle basis requires only SUS and OPE and can still solve when OCC fails.
          Object.assign(patch, settle(runNozzle(false)));
        } else {
          const failedContact = loadCases?.cases.find((c) => c.id !== 'OCC' && c.contactConverged === false);
          const failure = failedContact ? `the ${failedContact.id} contact states did not settle.` : run?.backgroundRun?.message;
          const frame = failure ? { status: 'UNDEFINED', anchors: {}, message: failure } : loadCases;
          Object.assign(patch, settle(checkNozzlesWithFrame(nozzleInputs, frame)));
        }
      }
      if (!loads.pending && sharesFlange) patch.flangeChecks = loads.flangeChecks ?? { status: 'UNDEFINED', basis: state.flangeCheck.basis, rows: [], message: run?.backgroundRun?.message };
      publish(patch);
    };
    publishLoads(solveSupportLoadsCached(model, supportLoadOptions));
    if (current()) startBackgroundSupportLoads({ current, set, revision, model, options: supportLoadOptions, shown: supportLoads, publish: publishLoads });
  };
}
