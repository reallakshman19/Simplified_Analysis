import {reviewedReducerOutlet,nativePtsReducerOutlet} from '../sketcher/commands/sourceReducerReview.js';
import {reviewedWallEvidence} from '../sketcher/commands/reviewedWall.js';
import { applySupportBatch } from './workspace/batchSupports.js';
import { segmentTransaction } from './workspace/segmentTransaction.js';
import { installHistory } from './store/history.js';
import { splitPoint } from './view/supportTool.js';
import { useAdvancedView } from './advanced/viewStore.js';
import { useViewOptions } from './view/viewOptions.js';
import { unitOnlyChange } from './advanced/units.js';
import {witnessMatchesSketch} from '../sketcher/adapters/sketchAnalysisInput.js';
import {useSketchStore} from '../sketcher/SketcherStore.js';
import {changedAnalysisFields,reviewFrameMismatch,reviewFrameMessage} from './store/analysisInputSnapshot.js';
import {physicalMemberLength} from '../sketcher/adapters/physicalMemberLength.js';
import {analysisProperties} from '../sketcher/adapters/analysisProperties.js';
import { create } from 'zustand';
import { getSIFData } from './GC3DSIFEngine.js';
import { editMaterialParams, materialBasisForSketch, materialParamsFromFile, withMaterialBasis } from './model/materialBasis.js';
import { resolveEffectivePipeSection } from '../core/solvers/gc3d/GC3DCalcEngine.js';
import { useAppStore } from '../store/appStore.js';
import { SUPPORT_LOAD_METHODS, VERTICAL_AXES } from './solvers/supportLoadMethods.js';
import { isNozzleLoadBasis } from './solvers/nozzleLoadBases.js';
import { DEFAULT_WEIGHT_SETTINGS } from './solvers/weightDefaults.js';
import { EXPANSION_RULES } from '../core/solvers/gc3d/expansionRules.js';
import { CALC_METHODS, DEFAULT_CALC_METHOD, FORCE_CONVENTIONS, DEFAULT_FORCE_CONVENTION, defaultIgnoreShortDrops } from '../core/solvers/gc3d/calcMethods.js';
import { createRunAnalysis,createInvalidateAnalysis,withRunsPaused } from './store/runAnalysis.js';
import { applySupportEdit } from './store/supportEdits.js';
import { canMarkRigid, closesRigidLoop, rigidSplitMass } from './model/rigidMembers.js';
import { insertCatalogRigid } from './model/catalogRigid.js';
import { weightCarryingPreload } from './store/springPreset.js';
import { build3DSimplifiedModelContract } from './model/3dSimplifiedModelContract.js';
import { explicitFlags } from './model/supportPresets.js';
import {calcCaseProfile} from './model/sketchCaseProfile.js';
import { DEFAULT_LOAD_CASES, applyLoadCaseEdit } from './model/loadCases.js';
import { DEFAULT_CODE_BASIS, normalizeCodeBasis } from './model/codeAllowables.js';
import { DEFAULT_FLANGE_CHECK, applyFlangeEdit } from './model/flangeCheck.js';
import { normalizeEquipmentConfig } from './model/equipmentConfig.js';
import { BEAM_ELEMENT_FEA_SETTINGS } from './model/solverWorkflow.js';
import { solveModeOf, solveModePatch } from './methods/solveModes.js';
import { DEFAULT_MODES, normalizeModes } from './model/modesSettings.js';
import { startModes,cancelModesRun } from './store/runModes.js';
import { resolvePipeDimensions } from '../core/geometry/pipeSchedules.js';
import { canonicalToGC3D } from '../core/geometry/adapters/canonicalToGC3D.js';
import { readFiniteNumber } from '../core/solvers/readFiniteNumber.js';
import { resolveEngineeringSettings } from '../core/settings/resolveEngineeringSettings.js';
import { isLargeModel } from './view/modelAppearance.js';

const toAnalysisMaterial = (material) => {
  const text = String(material ?? '').trim();
  if (!text || text === 'Carbon Steel') return 'Carbon steels, C ≤ 0.3%';
  if (text === 'Austenitic Stainless Steel 18 Cr 8 Ni') return 'Austenitic steels (TP304, 310, 316, 321, 347)';
  return text;
};

const toAnalysisUnitSystem = (projectUnitSystem) => (
  ['metric', 'si'].includes(String(projectUnitSystem).toLowerCase()) ? 'si' : 'imperial'
);

const computeAllowableSa = (f, Sc_psi, Sh_psi) => f * (1.25 * Sc_psi + 0.25 * Sh_psi);

/** Return SIF data for a valid hollow pipe section in inches, incorporating wall allowances. */
function fittingDataForSegment({ id, startNode, endNode, compType, od_in, wt_in, length_in = 1, corrosionAllowance_in, millTolerance_pct }, globalParams = {}) {
  const sec = resolveEffectivePipeSection({ id, startNode, endNode, od_in, wt_in, length_in: length_in || 1, corrosionAllowance_in, millTolerance_pct }, globalParams);
  if (sec.ok) {
    return getSIFData(compType, sec.odIn, sec.effectiveWallIn, true, 'LR');
  }
  return null;
}

function recomputeFittingMap(segments = [], existingFittingData = {}, params = {}) {
  const next = { ...existingFittingData };
  for (const seg of segments) {
    const computed = fittingDataForSegment(seg, params);
    const prev = existingFittingData[seg.id];
    if (computed && (!prev || prev.BRLEN_in == null && prev.BRLEN_mm == null && prev.R_e !== undefined)) {
      next[seg.id] = computed;
    }
  }
  return next;
}

function finiteOrNull(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function textOrEmpty(value) {
  return String(value ?? '').trim();
}

function buildInitialAnalysisState() {
  const resolved = useAppStore.getState().getResolvedEngineeringSettings();
  const installTemp_F = resolved.defaultInstallTemp_F;
  const designTemp_F = resolved.defaultOperateTemp_F !== 300 ? resolved.defaultOperateTemp_F : 450;
  const Sc_psi = resolved.allowableStressPsi;
  const Sh_psi = resolved.allowableStressPsi === 20000 ? 19400 : resolved.allowableStressPsi;
  const f = 1.0;

  return {
    nodes: {},
    segments: [],
    includeSIF: true,
    activeSolver: 'GC3D',
    ...BEAM_ELEMENT_FEA_SETTINGS,
    solveModeCustom: false, // UI only: Custom picked while the methods still match a mode (methods/solveModes.js)
    expansionRule: 'ANCHOR_NET', // owner, 2026-12-07: net between anchors by default; total run stays selectable
    forceConvention: DEFAULT_FORCE_CONVENTION, // owner, 2026-12-07: keep 12EI and 3EI, 12EI by default
    ignoreShortDrops: defaultIgnoreShortDrops(BEAM_ELEMENT_FEA_SETTINGS.calcMethod),
    frictionFactor: 0.3,
    lumpedResult: null,
    nozzleChecks: null,
    verticalAxis: useAppStore.getState().projectFrame.upAxis,
    weightDefaults: { ...DEFAULT_WEIGHT_SETTINGS },
    namedCaseInputProfile:null,reviewedPtsNativeWeightProfile:null,
    loadCases: { ...DEFAULT_LOAD_CASES }, // S4b: SUS, OPE, EXP, OCC (model/loadCases.js)
    codeBasis: { ...DEFAULT_CODE_BASIS }, // S6b: the source line for Sc, Sh, f (model/codeAllowables.js)
    flangeCheck: { ...DEFAULT_FLANGE_CHECK, perFlange: {} }, // S8a: basis, gasket, F_M, per flange (model/flangeCheck.js)
    flangeChecks: null, // S8a: the result, filled by the background run (store/backgroundFlangeChecks.js)
    equipmentConfig: { connections: [] },
    equipmentLoads: null,
    compatibility: null,
    resultWorkspaceRequest: null,
    modes: { ...DEFAULT_MODES }, // S10: mode count and low-frequency limit (model/modesSettings.js)
    modesResult: null, // S10: Modes (PCD), filled when the owner presses Run modes (store/runModes.js)
    codeStress: null, // Stress method "B31.3 code stress (Load cases, PCD)": {status, code, ratios} (store/codeStressRun.js)
    params: withMaterialBasis({ // S5a: E and alpha from PCD's curves
      deltaT_F: Math.max(0, designTemp_F - installTemp_F),
      installTemp_F,
      designTemp_F,
      Sc_psi,
      Sh_psi,
      f,
      Sa_psi: computeAllowableSa(f, Sc_psi, Sh_psi),
      corrosionAllowance_in: resolved.corrosionAllowance_in,
      millTolerance_pct: resolved.millTolerance_pct,
    }, toAnalysisMaterial(resolved.defaultMaterial)),
    fittingData: {},
    legResults: [],
    nodeResults: [],
    criticalNode: null,
    overallResult: null,
    solverDiagnostics: [],
    importDiagnostics: [],
    debugLog: [],
    logCounter: 0,
    splitCounter: 0,
    propertyEditWarnings: [],
    sketcherInput: null, savedSketcherInput:null, sourceImportSnapshot: null, archivedSourceSketch:null, sourceCustodyWitness:null,sourceCriticalHolds:[],sourceArchiveRequired:false, sourceOrientationReceipt:null,
    importPreview: false,
    inputReceipt:null,inputInvalidation:null,sketcherOutOfDate:false,supportReviewReceipt:null,upstreamScopeWitness:null,
    analysisRevision: 0, // runs so far (store/runAnalysis.js)
    runActivity: null,
    supportLoads: null,
    backgroundRun: null, // { revision, status: 'running' | 'done' | 'failed' } for Frame (PCD), step S3
    selectedSegmentIds: new Set(),
    selectedNodeId: null,
    activeSubTab: '3dview',
    colorMode: 'type', // 'type', 'material', 'od', 'wt'
    activeTool: 'select', // 'select', 'anchor'
    snapNodeId: null, // OSnap support for GC3D
    cameraCommand: null,
    viewSupportLoads: null,
    cameraViewMode: 'auto', // legacy callers
    hoverId: null,
    unitSystem: toAnalysisUnitSystem(resolved.projectUnitSystem),
    consoleCollapsed: false,
    config: {
      gridSnap_mm: 100,
      displayPrecision: { stress: 0, sif: 3, length: 1, force: 0 },
      defaultMaterial: toAnalysisMaterial(resolved.defaultMaterial),
      sifMinimum: 1.0,
      shortDropLimit_ft: resolved.shortDropLimit_ft,
      pipeDataSource: resolved.pipeDataSource,
      materialDataSource: resolved.materialDataSource,
    },
  };
}

export const useAnalysisStore = create((set, get) => ({
  ...buildInitialAnalysisState(),
  setColorMode: (mode) => set({ colorMode: mode }),
  setActiveTool: (tool) => set({ activeTool: tool, selectedSegmentIds: new Set(), selectedNodeId: null }),
  setSnapNodeId: (id) => set({ snapNodeId: id }),
  convertNodeToAnchor: (id) => {
    const { nodes } = get();
    if (nodes[id]) {
      set(s => ({
         nodes: {
            ...s.nodes,
            [id]: { ...s.nodes[id], type: 'anchor' }
         },
         activeTool: 'select', // Auto-switch back to select mode
         snapNodeId: null
      }));
      get().runAnalysis(); // Instantly trigger Pure Solver to recalculate constraints
    }
  },
  /** Imposed movement of an anchor (nozzle growth), in, global X/Y/Z; used by every method. */
  setAnchorMovement: (id, movement = {}) => {
    const node = get().nodes[id];
    if (!node || node.type !== 'anchor') return;
    const read = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    const next = { ...(node.imposedMovement_in || {}), ...movement };
    const imposedMovement_in = { x: read(next.x), y: read(next.y), z: read(next.z) };
    const isZero = !imposedMovement_in.x && !imposedMovement_in.y && !imposedMovement_in.z;
    const { imposedMovement_in: _previous, ...rest } = node;
    set((s) => ({ nodes: { ...s.nodes, [id]: isZero ? rest : { ...rest, imposedMovement_in } } }));
    get().runAnalysis();
  },
  /** Support editor (step S4a): type, six flags, spring rate, gap and friction; see supportEdits.js. */
  setNodeSupports: (ids, patch) => {
    const nodes=get().nodes,next=applySupportBatch(nodes,ids,patch);
    if(next!==nodes){set({nodes:next});get().runAnalysis();}
  },
  setNodeSupport: (id, patch) => {
    const node = get().nodes[id];
    if (!node) return;
    set((s) => ({ nodes: { ...s.nodes, [id]: applySupportEdit(node, patch) } }));
    get().runAnalysis();
  },
  /** WT-01 SP-06: set a spring's installed load to carry its share of the weight (spring held rigid). */
  setSpringPreloadFromWeight: (id) => {
    const { nodes, segments, fittingData, params, verticalAxis } = get();
    if (!nodes[id]) return null;
    const model = build3DSimplifiedModelContract({ nodes, segments, fittingData, params, verticalAxis, source: '3d-analysis-store' });
    const result = weightCarryingPreload(model, id, verticalAxis);
    if (result.preload_N > 0) get().setNodeSupport(id, { spring_preload_N: result.preload_N });
    return result;
  },
  /**
   * Mark an anchor as a vessel nozzle (step 4) and set its data: vesselOD_in, vesselThk_in,
   * nozzleOD_in, radialAxis, vesselAxis, allowStress_psi, allowables {F_r, V_L, V_C, M_L, M_C, M_T}
   * (lbf, in-lbf). `null` removes the nozzle.
   */
  setAnchorNozzle: (id, patch) => {
    const node = get().nodes[id];
    if (!node || node.type !== 'anchor') return;
    const { nozzle: previous, ...rest } = node;
    // allowables, allowablesNegative, typedLoads and flange merge key by key; null removes the flange or the negative limits (S9a).
    const merged = (key) => ({ ...(previous?.[key] || {}), ...(patch?.[key] || {}) });
    const flange = patch && 'flange' in patch ? (patch.flange === null ? undefined : { ...merged('flange'), typed: { ...(previous?.flange?.typed || {}), ...(patch.flange.typed || {}) } }) : previous?.flange;
    const negative = patch && patch.allowablesNegative === null ? undefined
      : previous?.allowablesNegative || patch?.allowablesNegative ? merged('allowablesNegative') : undefined;
    const nozzle = patch === null ? null : {
      ...(previous || {}), ...patch,
      allowables: merged('allowables'),
      ...(previous?.typedLoads || patch?.typedLoads ? { typedLoads: merged('typedLoads') } : {}),
      ...(negative ? { allowablesNegative: negative } : {}),
      ...(flange ? { flange } : {}),
    };
    if (nozzle && !flange) delete nozzle.flange;
    if (nozzle && !negative) delete nozzle.allowablesNegative;
    set((s) => ({ nodes: { ...s.nodes, [id]: nozzle ? { ...rest, nozzle } : rest } }));
    get().runAnalysis();
  },
  /**
   * Load a parsed project (parseCalc3DProject): a 3D Calc project as saved, or an old 3D Solver
   * project converted to a 3D Calc model (step 5 of the 3D merge plan).
   */
  loadCalc3DProject: (project) => {
    // A saved project brings back its results view; anything else starts on the defaults.
    useAdvancedView.setState({runs:[null,null],comparePaint:false,modeId:null});useViewOptions.setState({resultCase:project?.resultView?.resultCase??null,stressCategory:project?.resultView?.stressCategory??null,context:null,hoverTip:null,picture:null,pictureMessage:'',animateThermal:false});
    useAdvancedView.getState().resetVisibility();useAdvancedView.getState().setPoint(0,null);useAdvancedView.getState().setPoint(1,null);
    const clearSelection = { selectedSegmentIds: new Set(), selectedNodeId: null, snapNodeId: null, propertyEditWarnings: [] };
    if (project?.kind === 'legacy-pipe-solver-preview') {
      const imported = withRunsPaused(() => get().importFromCanonicalGeometry(project.geometry));
      if (!imported) return false;
      set({ compatibility: project.compatibility,namedCaseInputProfile:null,reviewedPtsNativeWeightProfile:null, ...clearSelection });
      get().runAnalysis();
      return true;
    }
    if (project?.kind === 'calc3d') {
      const { nodes, segments, fittingData } = project.model;
      if(project.projectFrame||VERTICAL_AXES.includes(project.settings?.verticalAxis)){
        const app=useAppStore.getState();
        withRunsPaused(()=>app.setProjectFrame(project.projectFrame??{...app.projectFrame,upAxis:project.settings.verticalAxis}));
      }
      set({
        nodes, segments, fittingData, params: materialParamsFromFile(get().params, project.params, segments[0]?.material), ...project.settings,
        verticalAxis:useAppStore.getState().projectFrame.upAxis,
        ...(project.weightDefaults ? { weightDefaults: { ...DEFAULT_WEIGHT_SETTINGS, ...project.weightDefaults } } : {}),
        namedCaseInputProfile:project.namedCaseInputProfile??null,reviewedPtsNativeWeightProfile:project.reviewedPtsNativeWeightProfile??null,
        loadCases: project.loadCases || { ...DEFAULT_LOAD_CASES },
        codeBasis: project.codeBasis || { ...DEFAULT_CODE_BASIS },
        flangeCheck: project.flangeCheck || { ...DEFAULT_FLANGE_CHECK, perFlange: {} },
        equipmentConfig: normalizeEquipmentConfig(project.equipmentConfig),
        compatibility: project.compatibility ?? null,
        modes: normalizeModes(project.modes), modesResult: null,
        importDiagnostics:project.importDiagnostics??[], sketcherInput:null,savedSketcherInput:project.savedSketcherInput??null,sketcherOutOfDate:project.sourceResendRequired===true,upstreamScopeWitness:null,sourceImportSnapshot:null,archivedSourceSketch:project.archivedSourceSketch??null,sourceCustodyWitness:project.sourceCustodyWitness??null,sourceCriticalHolds:project.sourceCriticalHolds??[],sourceArchiveRequired:project.sourceArchiveRequired===true,sourceOrientationReceipt:project.sourceOrientationReceipt??null,supportReviewReceipt:project.supportReviewReceipt??null, ...clearSelection,
      });
      get().requestCamera('fit', 'iso');
      if(project.sourceResendRequired===true)get().invalidateAnalysis('Saved input is out of date. Reopen the source sketch and send it to 3D Calc again.');
      else get().runAnalysis({previewOnly:project.awaitingReview===true});
      return true;
    }
    if (project?.kind !== 'legacy-3d') return false;
    set({ ...project.settings,namedCaseInputProfile:null,reviewedPtsNativeWeightProfile:null, loadCases: { ...DEFAULT_LOAD_CASES }, codeBasis: { ...DEFAULT_CODE_BASIS }, flangeCheck: { ...DEFAULT_FLANGE_CHECK, perFlange: {} }, equipmentConfig: { connections: [] }, compatibility: null, modes: { ...DEFAULT_MODES }, modesResult: null });
    // One run at the end, not one inside importFromSketcher and another below (S1).
    withRunsPaused(() => get().importFromSketcher(project.sketch.nodes, project.sketch.segments));
    const { params, segments, nodes, fittingData } = get();
    if (!segments.length) return false;
    const merged = { ...params, ...project.params };
    const nextParams = {
      ...withMaterialBasis(merged, segments[0].material, { keep: [] }),
      // The 3D Solver's allowable (maxStress) is kept as Sa when the project has one.
      Sa_psi: project.params.Sa_psi ?? computeAllowableSa(merged.f, merged.Sc_psi, merged.Sh_psi),
    };
    const withExtras = Object.fromEntries(Object.entries(nodes).map(([id, node]) => [id, { ...node, ...(project.nodeExtras?.[id] || {}) }]));
    set({ nodes: withExtras, params: nextParams, fittingData: recomputeFittingMap(segments, fittingData, nextParams), ...clearSelection });
    get().runAnalysis();
    return true;
  },
  requestCamera: (kind, view = null, points = null) => set(s => ({ cameraCommand: { kind, view, points, seq: (s.cameraCommand?.seq ?? 0) + 1 } })),
  setCameraViewMode: (mode) => {
    set({ cameraViewMode: mode });
    if (mode === 'auto') get().requestCamera('fit');
    else if (mode === 'selected') get().requestCamera('selected');
    else if (['top','front','right','iso'].includes(mode)) get().requestCamera('fit', mode);
  },
  setHoverId: (hoverId) => set(s => s.hoverId === hoverId ? s : { hoverId }),
  selectSegments: (ids, add = false) => set(s => ({ selectedSegmentIds: new Set([...(add ? s.selectedSegmentIds : []), ...ids]), selectedNodeId: null })),
  getUnitSystem: () => toAnalysisUnitSystem(useAppStore.getState().getResolvedEngineeringSettings().projectUnitSystem),
  syncDefaultsFromAppStore: ({ force = false, previousDefaults = null } = {}) => set((state) => {
    const next = useAppStore.getState().getResolvedEngineeringSettings();
    const prev = previousDefaults ? resolveEngineeringSettings(previousDefaults) : null;
    const prevSc = prev?.allowableStressPsi;
    const prevSh = prevSc === 20000 ? 19400 : prevSc;
    const Sc_psi = (force || !prev || state.params.Sc_psi === prevSc) ? next.allowableStressPsi : state.params.Sc_psi;
    const Sh_psi = (force || !prev || state.params.Sh_psi === prevSh || state.params.Sh_psi === prevSc)
      ? (next.allowableStressPsi === 20000 ? 19400 : next.allowableStressPsi)
      : state.params.Sh_psi;
    const installTemp_F = (force || !prev || state.params.installTemp_F === prev.defaultInstallTemp_F)
      ? next.defaultInstallTemp_F
      : state.params.installTemp_F;
    const designTemp_F = (force || (prev && next.defaultOperateTemp_F !== prev.defaultOperateTemp_F && (state.params.designTemp_F === prev.defaultOperateTemp_F || state.params.designTemp_F === 450)))
      ? next.defaultOperateTemp_F
      : state.params.designTemp_F;
    const corrosionAllowance_in = (force || !prev || state.params.corrosionAllowance_in === prev.corrosionAllowance_in)
      ? next.corrosionAllowance_in
      : state.params.corrosionAllowance_in;
    const millTolerance_pct = (force || !prev || state.params.millTolerance_pct === prev.millTolerance_pct)
      ? next.millTolerance_pct
      : state.params.millTolerance_pct;
    const defaultMaterial = (force || !prev || state.config.defaultMaterial === toAnalysisMaterial(prev.defaultMaterial))
      ? toAnalysisMaterial(next.defaultMaterial)
      : state.config.defaultMaterial;

    const nextParams = editMaterialParams(state.params, {}, {
      ...state.params,
      Sc_psi,
      Sh_psi,
      Sa_psi: computeAllowableSa(state.params.f, Sc_psi, Sh_psi),
      installTemp_F,
      designTemp_F,
      deltaT_F: Math.max(0, designTemp_F - installTemp_F),
      corrosionAllowance_in,
      millTolerance_pct,
    });

    return {
      unitSystem: toAnalysisUnitSystem(next.projectUnitSystem),
      params: nextParams,
      fittingData: recomputeFittingMap(state.segments, state.fittingData, nextParams),
      config: {
        ...state.config,
        defaultMaterial,
        shortDropLimit_ft: next.shortDropLimit_ft,
        pipeDataSource: next.pipeDataSource,
        materialDataSource: next.materialDataSource,
      },
    };
  }),

  setNodes: (nodes) => {
    set({ nodes, legResults: [], nodeResults: [], criticalNode: null, overallResult: null, solverDiagnostics: [], importDiagnostics: [] });
    useAppStore.getState().markResultsStale();
  },
  setSegments: (segments) => { set({ segments }); get().runAnalysis(); },
  setIncludeSIF: (val) => { set({ includeSIF: val }); get().runAnalysis(); },
  // WT-01 S-09 option C. Undefined = one global temperature, so existing inputs keep their fingerprint.
  setTemperatureBasis: (basis) => {
    if (!['GLOBAL', 'PER_LINE'].includes(basis)) return;
    set({ temperatureBasis: basis === 'PER_LINE' ? 'PER_LINE' : undefined }); get().runAnalysis();
  },
  setExpansionRule: (rule) => {
    if (!EXPANSION_RULES.some((r) => r.id === rule)) return;
    set({ expansionRule: rule }); get().runAnalysis();
  },
  setCalcMethod: (method) => {
    if (!CALC_METHODS.some((m) => m.id === method)) return;
    set({ calcMethod: method, ignoreShortDrops: defaultIgnoreShortDrops(method) }); get().runAnalysis();
  },
  useBeamElementFEA: () => get().setSolveMode('FULL'),
  setSolveMode: (id) => {
    const state = get();
    if (state.compatibility?.mode === 'preview') return;
    if (id === 'CUSTOM') { set({ solveModeCustom: true }); return; }
    const patch = solveModePatch(state, id);
    if (!patch) return;
    if (solveModeOf(state) === id) { set({ solveModeCustom: false }); return; }
    set({ ...patch, solveModeCustom: false }); get().runAnalysis();
  },
  convertLegacyGeometry: () => {
    const state = get();
    if (state.compatibility?.mode !== 'preview') return;
    const defaults = buildInitialAnalysisState();
    const params = withMaterialBasis(defaults.params, state.segments[0]?.material, { keep: [] });
    set({
      ...BEAM_ELEMENT_FEA_SETTINGS, compatibility: { ...state.compatibility, mode: 'converted' },
      params, fittingData: recomputeFittingMap(state.segments, state.fittingData, params),
      loadCases: defaults.loadCases, codeBasis: defaults.codeBasis, weightDefaults: defaults.weightDefaults,
      flangeCheck: defaults.flangeCheck, equipmentConfig: defaults.equipmentConfig, modes: defaults.modes,
      expansionRule: defaults.expansionRule, forceConvention: defaults.forceConvention, ignoreShortDrops: defaults.ignoreShortDrops,
      includeSIF: defaults.includeSIF, verticalAxis: defaults.verticalAxis, frictionFactor: defaults.frictionFactor,
    });
    get().runAnalysis();
  },
  requestEquipmentWorkspace: () => set({ resultWorkspaceRequest: 'equipment' }),
  setForceConvention: (convention) => {
    if (!FORCE_CONVENTIONS.some((c) => c.id === convention)) return;
    set({ forceConvention: convention }); get().runAnalysis();
  },
  setIgnoreShortDrops: (value) => { set({ ignoreShortDrops: Boolean(value) }); get().runAnalysis(); },
  setFrictionFactor: (value) => {
    const friction = Number(value);
    if (!Number.isFinite(friction) || friction < 0) return;
    set({ frictionFactor: friction }); get().runAnalysis();
  },
  setSupportLoadMethod: (method) => {
    if (!SUPPORT_LOAD_METHODS.some((m) => m.id === method)) return;
    set({ supportLoadMethod: method }); get().runAnalysis();
  },
  setNozzleLoadBasis: (basis) => {
    if (!isNozzleLoadBasis(basis)) return;
    set({ nozzleLoadBasis: basis }); get().runAnalysis();
  },
  setWeightDefaults: (settings) => { set({ weightDefaults: { ...DEFAULT_WEIGHT_SETTINGS, ...settings } }); get().runAnalysis(); },
  setVerticalAxis: (axis) => {
    if (!VERTICAL_AXES.includes(axis)) return;
    const app=useAppStore.getState();
    app.setProjectFrame({...app.projectFrame,upAxis:axis});
  },
  setActiveSolver: (solver) => {
    if (!['GC3D', 'BRANCH_SCREENING'].includes(solver)) {
      get().log('SOLVER_GUARD', `Blocked unsupported 3D solver selection: ${solver}. Topology router allows GC3D and Branch Screening only.`);
      set({ activeSolver: 'GC3D' });
      get().runAnalysis();
      return;
    }
    set({ activeSolver: solver });
    get().runAnalysis();
  },
  /** Allowables card (S6b): the source line; Sc, Sh and f stay in params. */
  setCodeBasis: (patch) => {
    set({ codeBasis: normalizeCodeBasis({ ...get().codeBasis, ...patch }) });
    get().runAnalysis();
  },
  /** Flange check (S8a): {basis | gasket | F_M} or {segmentId, gasket | G_mm | rating_psi}. */
  setFlangeCheck: (patch) => {
    set({ flangeCheck: applyFlangeEdit(get().flangeCheck, patch) });
    get().runAnalysis();
  },
  setEquipmentConfig: (equipmentConfig) => {
    set({ equipmentConfig: normalizeEquipmentConfig(equipmentConfig) });
    get().runAnalysis();
  },
  /** Modes (PCD) settings (S10): {count | lowFrequencyHz}. Changes take effect on the next Run modes. */
  setModes: (patch) => {
    cancelModesRun();
    set({modes:normalizeModes({...get().modes,...patch}),modesResult:null});
  },
  /** Modes (PCD) (S10): solve now in the worker; resolves when the result is in modesResult. */
  runModes: () => get().compatibility?.mode === 'preview' ? Promise.resolve() : startModes({ get, set }),
  /** Case editor (S4b): temperatures write the params every method reads; see model/loadCases.js. */
  setLoadCases: (patch, preferUnit = 'F') => {
    const { loadCases, params } = applyLoadCaseEdit(get().params, get().loadCases, patch, preferUnit);
    set({ loadCases });
    if (params) get().setParams(params);
    else get().runAnalysis();
  },
  setParams: (p) => {
    set(s => {
      const merged = editMaterialParams(s.params, p, { ...s.params, ...p });
      const { f, Sc_psi, Sh_psi } = merged;
      const nextParams = { ...merged, Sa_psi: f * (1.25 * Sc_psi + 0.25 * Sh_psi) };
      const wallChanged = p && (p.corrosionAllowance_in !== undefined || p.millTolerance_pct !== undefined);
      return {
        params: nextParams,
        ...(wallChanged ? { fittingData: recomputeFittingMap(s.segments, s.fittingData, nextParams) } : {}),
      };
    });
    get().runAnalysis();
  },
  /** Params card: take E and alpha from the curves again, for typed or file values. */
  useMaterialCurves: () => {
    set((s) => ({ params: withMaterialBasis(s.params, s.segments[0]?.material, { keep: [] }) }));
    get().runAnalysis();
  },
  toggleSegmentSelection: (id, multi) => set((s) => {
    const newSelected = new Set(multi ? s.selectedSegmentIds : []);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    return { selectedSegmentIds: newSelected, selectedNodeId: null };
  }),
  setSelectedNode: (id) => set({ selectedNodeId: id, selectedSegmentIds: new Set() }),
  clearSelection: () => set({ selectedSegmentIds: new Set(), selectedNodeId: null }),
  setActiveSubTab: (tab) => set({ activeSubTab: tab }),
  setUnitSystem: (sys) => {
    const projectUnitSystem = ['si', 'metric'].includes(String(sys).toLowerCase()) ? 'metric' : 'imperial';
    useAppStore.getState().setEngineeringDefault('projectUnitSystem', projectUnitSystem);
  },
  toggleConsole: () => set(s => ({ consoleCollapsed: !s.consoleCollapsed })),
  log: (step, msg) => set(s => {
    const sequence = s.logCounter || 0;
    return {
      logCounter: sequence + 1,
      debugLog: [...s.debugLog, { step, msg, sequence, timestamp: `ui-${String(sequence).padStart(3, '0')}` }],
    };
  }),
  clearLog: () => set({ debugLog: [], logCounter: 0 }),

  moveNode: (id, newPos) => {
    set(s => ({ nodes: { ...s.nodes, [id]: { ...s.nodes[id], pos: newPos } } }));
    get().recalcSegmentLengths();
    get().runAnalysis();
  },

  adjustSegmentDelta: (segId, dx, dy, dz) => {
    const { nodes, segments } = get();
    const seg = segments.find(s => s.id === segId);
    if (!seg) return;

    // Simple approach: Adjust the endNode position based on startNode + new deltas
    // In a real FEA app, this would shift the entire downstream system.
    const startNode = nodes[seg.startNode];
    const endNodeId = seg.endNode;

    if (startNode) {
       const newPos = [
          startNode.pos[0] + dx,
          startNode.pos[1] + dy,
          startNode.pos[2] + dz
       ];
       get().moveNode(endNodeId, newPos);
    }
  },

  recalcSegmentLengths: () => {
    const { nodes, segments } = get();
    const updated = segments.map(seg => {
      const n1 = nodes[seg.startNode]?.pos;
      const n2 = nodes[seg.endNode]?.pos;
      if (!n1 || !n2) return seg;
      const dx = n2[0]-n1[0], dy = n2[1]-n1[1], dz = n2[2]-n1[2];
      const length_mm = Math.sqrt(dx*dx + dy*dy + dz*dz);
      return { ...seg, length_in: length_mm / 25.4 };
    });
    set({ segments: updated });
  },

  updateSegmentProperty: (segIds, updates, engineeringBatch = false) => {
    const {patch,changedCount,warnings}=segmentTransaction(get(),segIds,updates,engineeringBatch,{fittingDataForSegment,computeAllowableSa});
    if(patch){set({...patch,propertyEditWarnings:warnings});get().runAnalysis();}
    else if(warnings.length)set({propertyEditWarnings:warnings});
    return {changedCount,warnings};
  },

  setSegmentRigid: (id, rigid) => {
    const { segments, nodes } = get();
    const segment = segments.find(member => member.id === id);
    if (!segment || (segment.rigid === true) === rigid) return false;
    if (rigid && (!canMarkRigid(segment, nodes) || closesRigidLoop(segment, nodes, segments))) {
      set({ propertyEditWarnings: ['A rigid member must be straight, have distinct ends, and leave its rigid links free of loops.'] });
      return false;
    }
    const next = { ...segment };
    if (rigid) next.rigid = true;
    else delete next.rigid;
    set({ segments: segments.map(member => member === segment ? next : member), propertyEditWarnings: [] });
    get().runAnalysis();
    return true;
  },

  placeCatalogRigid: (id, point, rowId) => {
    const result = insertCatalogRigid(get(), id, point, rowId);
    if (result.error) return result;
    set({ ...result.patch, selectedSegmentIds: new Set([result.rigidId]), selectedNodeId: null, propertyEditWarnings: [] });
    get().runAnalysis();
    return result;
  },

  splitSegmentAtPoint: (segId, point, supportType = 'anchor') => {
    const { nodes, segments, fittingData } = get();
    const segIdx = segments.findIndex(s => s.id === segId);
    if (segIdx === -1) return;

    const origSeg = segments[segIdx];
    if (origSeg.arc) return;
    const startNode = nodes[origSeg.startNode];
    const endNode = nodes[origSeg.endNode];

    if (!startNode || !endNode) return;

    const projected = splitPoint(startNode.pos, endNode.pos, [point.x,point.y,point.z]);
    if (!projected) return;
    point = {x:projected[0],y:projected[1],z:projected[2]};
    // Create deterministic support node id for snapshot-safe split operations
    const safeSegId = String(segId).replace(/[^A-Za-z0-9_-]/g, '_');
    const existingIds = new Set(Object.keys(nodes));
    let splitCounter = get().splitCounter || 0;
    let newNodeId = `N_SPLIT_${safeSegId}_${splitCounter}`;
    while (existingIds.has(newNodeId)) {
      splitCounter += 1;
      newNodeId = `N_SPLIT_${safeSegId}_${splitCounter}`;
    }
    const newNodes = {
        ...nodes,
        [newNodeId]: applySupportEdit({pos: projected, type:'free', label: newNodeId},{type:supportType})
    };

    // Calculate lengths
    const dx1 = point.x - startNode.pos[0];
    const dy1 = point.y - startNode.pos[1];
    const dz1 = point.z - startNode.pos[2];
    const len1_in = Math.sqrt(dx1*dx1 + dy1*dy1 + dz1*dz1) / 25.4;

    const dx2 = endNode.pos[0] - point.x;
    const dy2 = endNode.pos[1] - point.y;
    const dz2 = endNode.pos[2] - point.z;
    const len2_in = Math.sqrt(dx2*dx2 + dy2*dy2 + dz2*dz2) / 25.4;

    // Create 2 new segments
    const seg1 = {
        ...origSeg,
        ...rigidSplitMass(origSeg, len1_in / (len1_in + len2_in)),
        id: `${origSeg.id}-A`,
        endNode: newNodeId,
        length_in: len1_in, length_mm: len1_in*25.4
    };

    const seg2 = {
        ...origSeg,
        ...rigidSplitMass(origSeg, len2_in / (len1_in + len2_in)),
        id: `${origSeg.id}-B`,
        startNode: newNodeId,
        length_in: len2_in, length_mm: len2_in*25.4
    };

    const newSegments = [...segments];
    newSegments.splice(segIdx, 1, seg1, seg2);

    // Copy SIF data
    const newFittingData = { ...fittingData };
    if (newFittingData[origSeg.id]) {
        newFittingData[seg1.id] = { ...newFittingData[origSeg.id] };
        newFittingData[seg2.id] = { ...newFittingData[origSeg.id] };
        delete newFittingData[origSeg.id];
    } else {
        const data = fittingDataForSegment(origSeg, get().params);
        if (data) {
          newFittingData[seg1.id] = data;
          newFittingData[seg2.id] = { ...data };
        }
    }

    set({ nodes: newNodes, segments: newSegments, fittingData: newFittingData, activeTool: 'select', splitCounter: splitCounter + 1, selectedNodeId:newNodeId, selectedSegmentIds:new Set() });
    get().runAnalysis();
    return newNodeId;
  },

  runAnalysis: createRunAnalysis(set,get),
  invalidateAnalysis:createInvalidateAnalysis(set,get),

  /** Hydrate the 3D workspace from the Viewer model after canonical validation. */
  importFromCanonicalGeometry: (geometry) => {
    useAdvancedView.setState({runs:[null,null],comparePaint:false,modeId:null});useViewOptions.setState({resultCase:null,stressCategory:null,context:null,hoverTip:null,picture:null,pictureMessage:'',animateThermal:false});
    useAdvancedView.getState().resetVisibility();useAdvancedView.getState().setPoint(0,null);useAdvancedView.getState().setPoint(1,null);
    const { config, params, includeSIF } = get();
    const { nodes, segments, fittingData, diagnostics, summary } = canonicalToGC3D(geometry, {
      params,
      includeSIF,
      defaultMaterial: config.defaultMaterial,
    });
    if (!summary.validationOk || !segments.length) return false;

    const nextParams = {
      ...withMaterialBasis(params, segments[0].material, { keep: [] }),
      Sa_psi: computeAllowableSa(params.f, params.Sc_psi, params.Sh_psi),
    };
    set({
      nodes,
      segments,
      fittingData: recomputeFittingMap(segments, fittingData, nextParams),
      importDiagnostics: diagnostics,
      equipmentConfig: { connections: [] },
      compatibility: null,
      namedCaseInputProfile:null,reviewedPtsNativeWeightProfile:null,sketcherInput:null,savedSketcherInput:null,sketcherOutOfDate:false,upstreamScopeWitness:null,sourceImportSnapshot:null,archivedSourceSketch:null,sourceCustodyWitness:null,sourceCriticalHolds:[],sourceArchiveRequired:false,sourceOrientationReceipt:null,supportReviewReceipt:null,
      params: nextParams,
      activeTool: 'select',
      selectedSegmentIds: new Set(),
      selectedNodeId: null,
      snapNodeId: null,
      cameraViewMode: 'auto',
    });
    get().requestCamera('fit', 'iso');
    get().runAnalysis();
    return true;
  },

  /**
   * A route from a UXML file (GLB-PCF-2.5-Editor "Export UXML"), read by
   * core/geometry/adapters/uxmlToCanonical.js. Imports the geometry, then the support gaps the
   * canonical import does not carry, with one run at the end.
   */
  importFromUxmlResult: ({ geometry, supportExtras = {}, sourceRestraints = [] }) => {
    let ok = false;
    withRunsPaused(() => {
      ok = get().importFromCanonicalGeometry(geometry);
      if (!ok) return;
      const nodes = { ...get().nodes };
      for (const [id, extra] of Object.entries(supportExtras)) if (nodes[id]) nodes[id] = { ...nodes[id], ...extra };
      set({ nodes });
    });
    const unassignedRows = sourceRestraints.some(record => record.declared && (!record.nodeId || !get().nodes[record.nodeId]?.supportType));
    if (ok) get().runAnalysis({ previewOnly: unassignedRows });
    return ok;
  },

  splitSegment: (segId, ratio) => {
    const state = get();
    const segIdx = state.segments.findIndex(s => s.id === segId);
    if (segIdx === -1) return;

    const seg = state.segments[segIdx];
    if (seg.arc || (seg.rigid && !(ratio > 0 && ratio < 1))) return;
    const n1 = state.nodes[seg.startNode];
    const n2 = state.nodes[seg.endNode];

    // Linear Interpolation
    const newPos = [
        n1.pos[0] + (n2.pos[0] - n1.pos[0]) * ratio,
        n1.pos[1] + (n2.pos[1] - n1.pos[1]) * ratio,
        n1.pos[2] + (n2.pos[2] - n1.pos[2]) * ratio,
    ];

    let splitCounter = state.splitCounter || 0;
    let newNodeId = `N_split_${splitCounter}`;
    while (state.nodes[newNodeId]) {
      splitCounter += 1;
      newNodeId = `N_split_${splitCounter}`;
    }
    const newSeg1Id = `S_${splitCounter}_1`;
    const newSeg2Id = `S_${splitCounter}_2`;

    const newNodes = { ...state.nodes, [newNodeId]: { pos: newPos, type: 'free' } };

    const newSegments = [...state.segments];
    newSegments.splice(segIdx, 1); // Remove old segment

    // Push new segments (preserving OD, WT, Material, etc.)
    const lengths = (share) => {
      if (!seg.rigid) return { length_in: seg.length_in * share };
      const length_mm = Math.hypot(...n2.pos.map((coordinate, axis) => coordinate - n1.pos[axis])) * share;
      return { length_in: length_mm / 25.4, length_mm, ...rigidSplitMass(seg, share) };
    };
    newSegments.push({ ...seg, id: newSeg1Id, endNode: newNodeId, ...lengths(ratio) });
    newSegments.push({ ...seg, id: newSeg2Id, startNode: newNodeId, ...lengths(1 - ratio) });

    set({ nodes: newNodes, segments: newSegments, splitCounter: splitCounter + 1 });
    get().runAnalysis();
  },

  deleteNode: (nodeId) => {
    const state = get();
    const newNodes = { ...state.nodes };
    delete newNodes[nodeId];

    const newSegments = state.segments.filter(s => s.startNode !== nodeId && s.endNode !== nodeId);

    set({ nodes: newNodes, segments: newSegments });
    get().runAnalysis();
  },

  // Import directly from the Sketcher graph (nodes: {id: {pos, type}}, segments: [{id, startNode, endNode, properties}], settings: { designTemperature })
  importFromSketcher: (sketchNodes, sketchSegments, sketchSettings = {}) => {
    useAdvancedView.setState({runs:[null,null],comparePaint:false,modeId:null});useViewOptions.setState({resultCase:null,stressCategory:null,context:null,hoverTip:null,picture:null,pictureMessage:'',animateThermal:false});
    useAdvancedView.getState().resetVisibility();useAdvancedView.getState().setPoint(0,null);useAdvancedView.getState().setPoint(1,null);
      const nodes = {};
      const segments = [];
      const fittingData = {};
      const importDiagnostics = Array.isArray(sketchSettings.sourceDiagnostics)?[...sketchSettings.sourceDiagnostics]:[];

      // Convert sketcher nodes — preserve type (anchor, elbow, tee, free)
      Object.entries(sketchNodes).forEach(([id, node]) => {
          const nodeProps = node.properties || {};
          const nodeLocation = { nodeId: id, sourceBranchId: node.meta?.sourceBranchId };
          if (node.meta?.catalogueTeeGroup?.massAssignment === 'GROUP_TOTAL_NOT_DISTRIBUTED') {
              importDiagnostics.push({
                  severity: 'warn', code: 'CATALOGUE_TEE_GROUP_MASS_UNASSIGNED',
                  message: `Tee ${id} has one source group weight; mass distribution to solver elements is unresolved. Review before interpreting mass-dependent results.`,
                  data: nodeLocation,
              });
          }
          const evidence = node.meta?.sourceSupportEvidence;
          if (evidence?.length && !node.supportType && !nodeProps.supportType && !node.support && !Object.values(node.restraint || {}).some(Boolean)) {
              importDiagnostics.push({
                  severity: 'warn', code: 'SOURCE_SUPPORT_FUNCTION_UNRESOLVED',
                  message: `Source support at ${id} has no assigned restraint; geometry is retained.`,
                  data: { ...nodeLocation, sourceRecordIds: Array.isArray(evidence) ? evidence.map(record => record?.recordId).filter(Boolean) : [], sourceRecognition: Array.isArray(evidence) ? evidence.flatMap(r => r.classification ? [{recordId:r.recordId,...r.classification}] : []) : [] },
              });
          }

          const reviewedFixedAnchor=node.supportType==='anchor'&&
              node.meta?.supportMappingReceipts?.some(r=>r.kind==='ANCHOR')&&
              ['x','y','z','rx','ry','rz'].every(axis=>node.restraint?.[axis]===true);
          nodes[id] = {
              pos: node.pos,
              // GC3D's anchor spans use the node's role, while frame inputs use
              // supportType and restraint flags. Project the same reviewed law to both.
              type: reviewedFixedAnchor?'anchor':node.type || 'free',
              label: node.label || id,
              support: node.support || null,
              frictionFactor: node.support?.frictionFactor ?? node.frictionFactor ?? null,

              // Slice D — support/restraint property contract fields
              supportType: node.supportType || nodeProps.supportType || (!sketchSettings.sourceFormat || ['anchor','guide','support','rest','spring'].includes(node.type) ? node.type || '' : ''),
              // Only the flags that were set; the support type's preset fills the rest (S4a).
              restraint: explicitFlags(node.restraint || nodeProps.restraint || {}),
              spring_N_per_mm: node.spring_N_per_mm !== undefined ? node.spring_N_per_mm : nodeProps.spring_N_per_mm ?? null,
              spring_preload_N: node.spring_preload_N !== undefined ? node.spring_preload_N : nodeProps.spring_preload_N ?? null,
              gap_mm: node.gap_mm ?? nodeProps.gap_mm ?? null,
              ...(node.bilateralVerticalAxis?{bilateralVerticalAxis:node.bilateralVerticalAxis}:{}),
              supportTag: textOrEmpty(node.supportTag || nodeProps.supportTag),
              rawProperties: { ...nodeProps, ...(node.meta?{sketcherSourceMeta:structuredClone(node.meta)}:{}) },
              ...(node.sourceComponentUid?{sourceComponentUid:node.sourceComponentUid}:{}),
          };
      });

      // Convert sketcher segments
      sketchSegments.forEach((seg, idx) => {
          const n1 = sketchNodes[seg.startNode];
          const n2 = sketchNodes[seg.endNode];
          if (!n1 || !n2) return;

          const dx = n2.pos[0] - n1.pos[0];
          const dy = n2.pos[1] - n1.pos[1];
          const dz = n2.pos[2] - n1.pos[2];
          const length_mm = Math.sqrt(dx*dx + dy*dy + dz*dz);
          const length_in = length_mm / 25.4;

          // Dominant axis
          let axis = 'X';
          if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > Math.abs(dz)) axis = 'Y';
          if (Math.abs(dz) > Math.abs(dx) && Math.abs(dz) > Math.abs(dy)) axis = 'Z';

          const props = seg.properties || {};
          const segmentId = seg.id || `S${idx}`;
          const segmentLocation = { segmentId, sourceBranchId: props.sourceBranchId, sourceRecordId: props.sourceRecordId };

          const dn_mm = readFiniteNumber(props.pipe?.dn_mm ?? props.dn_mm ?? props.dn ?? props.bore ?? seg.dn_mm ?? seg.dn ?? seg.bore);
          const nps = textOrEmpty(props.pipe?.nps ?? props.nps);
          const schedule = textOrEmpty(props.pipe?.schedule ?? props.schedule);
          const suppliedOd = props.pipe?.od_mm ?? props.od_mm ?? props.od;
          const suppliedWall = props.pipe?.wall_mm ?? props.wall_mm ?? props.wt ?? props.wt_mm;
          // An explicitly assigned DN and schedule may resolve a complete catalog section.
          const section = (suppliedOd == null && suppliedWall == null && dn_mm > 0 && schedule)
              ? resolvePipeDimensions(dn_mm, schedule) : null;
          const od_mm = section?.isQualified ? section.od : readFiniteNumber(suppliedOd);
          const wall_mm = section?.isQualified ? section.wt : readFiniteNumber(suppliedWall);
          const od_in = od_mm == null ? null : od_mm / 25.4;
          const wt_in = wall_mm == null ? null : wall_mm / 25.4;

          const authored=analysisProperties(props);
          const materialText=textOrEmpty(authored.material)||textOrEmpty(seg.material);
          const explicitMaterial=sketchSettings.sourceFormat&&materialText.toUpperCase()==='UNKNOWN'?'':materialText;
          const material=explicitMaterial||get().config.defaultMaterial;
          if (!explicitMaterial) {
              importDiagnostics.push({
                  severity: 'warn', code: 'SKETCHER_MATERIAL_DEFAULT_USED',
                  message: `${seg.id}: material unspecified; configured analysis material used.`,
                  data: segmentLocation,
              });
          }
          const materialDensity_kg_m3=readFiniteNumber(authored.materialDensity_kg_m3);
          const ratingClass=finiteOrNull(authored.ratingClass);
          const designTemperature_C=finiteOrNull(authored.designTemperature_C);
          const designPressure_barg=finiteOrNull(authored.designPressure_barg);
          const fluidDensity_kg_m3=readFiniteNumber(authored.fluidDensity_kg_m3);
          const insulationThickness_mm=readFiniteNumber(authored.insulationThickness_mm);
          const insulationDensity_kg_m3=readFiniteNumber(authored.insulationDensity_kg_m3);
          const componentWeight_kg=readFiniteNumber(authored.componentWeight_kg);
          const componentLength_mm=finiteOrNull(authored.componentLength_mm);

          const placementRatio = finiteOrNull(props.placementRatio);
          const requestedPlacementRatio = finiteOrNull(props.requestedPlacementRatio);
          const actualPlacementRatio = finiteOrNull(props.actualPlacementRatio);
          const placementWasClamped = Boolean(props.placementWasClamped);
          const minimumPipeStub_mm = finiteOrNull(props.minimumPipeStub_mm);
          const componentStartDistance_mm = finiteOrNull(props.componentStartDistance_mm);
          const componentEndDistance_mm = finiteOrNull(props.componentEndDistance_mm);
          const splitParentSegmentId = textOrEmpty(props.splitParentSegmentId);
          const splitRole = textOrEmpty(props.splitRole);

          const masterDbRowId = textOrEmpty(props.masterDbRowId);
          const masterDbVersion = textOrEmpty(props.masterDbVersion);
          const masterDbProvenance = props.masterDbProvenance ? { ...props.masterDbProvenance } : null;

          let compType = String(props.type || seg.compType || seg.type || 'PIPE').trim().toUpperCase();
          if (compType === 'BRANCH LEG') compType = 'BRANCH';

          // Inject fitting types if connected to an elbow or tee node
          // This ensures the GC3D solver applies proper Stress Intensification Factors (SIFs)
          const node1Type = sketchNodes[seg.startNode]?.type;
          const node2Type = sketchNodes[seg.endNode]?.type;
          
          if (!sketchSettings.sourceFormat&&!Number.isSafeInteger(sketchSettings.sourceModelRevision)&&(compType === 'PIPE' || compType === 'FITTING_LEG')) {
              if (node1Type === 'elbow' || node2Type === 'elbow') compType = 'ELBOW';
              else if (node1Type === 'tee' || node2Type === 'tee') compType = 'TEE';
          }

          if (Number.isSafeInteger(sketchSettings.sourceModelRevision) && (props.sourceElbowArc || props.editedElbowArc)) {
              importDiagnostics.push({
                  severity: 'warn', code: 'SKETCHER_CURVED_MEMBER_IDEALIZATION',
                  message: `${seg.id}: physical arc retained in source; current analytical member uses its chord. Review curved-member flexibility before interpreting results.`,
                  data: segmentLocation,
              });
          }
          const wallReview=reviewedWallEvidence(props),outletReview=reviewedReducerOutlet(seg,sketchNodes,sketchSegments)??(sketchSettings.sourceFormat==='uxml'?nativePtsReducerOutlet(seg,sketchSegments):null);
          const gcSeg = {
              id: segmentId,
              startNode: seg.startNode,
              endNode: seg.endNode,
              compType,
              type: compType,
              ...(props.calc3dRigid === true ? { rigid: true } : {}),
              ...(props.component ? { component: structuredClone(props.component) } : {}),
              axis,
              length_in,
              length_mm,
              od_in,
              wt_in,
              ...(wallReview?.valid?{corrosionAllowance_in:wallReview.corrosion_mm/25.4,millTolerance_pct:wallReview.millTolerance_pct}:{}),
              ...(outletReview?.valid?{reducerOutlet:{od_mm:outletReview.od_mm,wall_mm:outletReview.wall_mm}}:{}),

              // Slice D — 3D Simplified assignable property contract fields
              dn_mm,
              nps,
              schedule,
              od_mm,
              wall_mm,
              material,
              materialDensity_kg_m3,
              ratingClass,
              designTemperature_C,
              designPressure_barg,
              fluidDensity_kg_m3,
              insulationThickness_mm,
              insulationDensity_kg_m3,
              componentWeight_kg,
              componentLength_mm,

              placementRatio,
              requestedPlacementRatio,
              actualPlacementRatio,
              placementWasClamped,
              minimumPipeStub_mm,
              componentStartDistance_mm,
              componentEndDistance_mm,
              splitParentSegmentId,
              splitRole,

              // Slice M — structured properties
              component: props.component || null,
              pipe: props.pipe || null,
              contents: props.contents || null,
              insulation: props.insulation || null,
              operating: props.operating || null,
              lineClass: props.lineClass || null,

              propertySource: props.propertySource || 'sketcher-segment-properties',
              pipeSectionSource: section?.isQualified ? section.source : 'sketcher-segment-properties',
              masterDbRowId,
              masterDbVersion,
              masterDbProvenance,
              rawProperties: { ...props },
              physicalMemberLength: physicalMemberLength(seg,sketchNodes),
          };

          segments.push(gcSeg);
          const data = fittingDataForSegment(gcSeg, get().params);
          if (data) fittingData[gcSeg.id] = data;
      });

      // Auto-classify terminal nodes (1 connection) as anchors if not already set
      const connCount = {};
      segments.forEach(s => {
          connCount[s.startNode] = (connCount[s.startNode] || 0) + 1;
          connCount[s.endNode]   = (connCount[s.endNode]   || 0) + 1;
      });
      Object.entries(nodes).forEach(([id, node]) => {
          if (node.type === 'free' && connCount[id] === 1) {
              const source=sketchNodes[id];
              if(sketchSettings.sourceFormat||Number.isSafeInteger(sketchSettings.sourceModelRevision)||source.meta?.sourceBranchId||source.meta?.sourceSupportEvidence?.length||source.sourceComponentUid){
                  importDiagnostics.push({
                      severity: 'warn', code: 'SOURCE_TERMINAL_RESTRAINT_UNRESOLVED',
                      message: `Source terminal ${id} remains free; assign the actual boundary condition.`,
                      data: { nodeId: id, sourceBranchId: source.meta?.sourceBranchId },
                  });
              }else nodes[id] = { ...node, type: 'anchor' }; // legacy authored route convention
          }
      });

      // Apply global settings (Design Temperature)
      let currentParams = { ...get().params };
      if (Number.isFinite(sketchSettings.designTemperature)) {
          currentParams.designTemp_F = sketchSettings.designTemperature;
          currentParams.deltaT_F = Math.max(0, sketchSettings.designTemperature - (currentParams.installTemp_F ?? 70));
      }

      const reviewedCase=calcCaseProfile(sketchSettings.sketchCaseProfile,currentParams);
      if(reviewedCase)currentParams={...currentParams,...reviewedCase.params};

      // S5a: every route takes E and alpha from the curves of its pipe material. An import replaces typed values.
      if(segments[0]){
          const uxml=sketchSettings.sourceFormat==='uxml';
          currentParams=uxml?withMaterialBasis(currentParams,segments[0].material,{keep:[]}):materialBasisForSketch(currentParams,segments[0].material);
          if(uxml)currentParams.Sa_psi=computeAllowableSa(currentParams.f,currentParams.Sc_psi,currentParams.Sh_psi);
      }
      set({
          nodes, segments, fittingData:sketchSettings.sourceFormat==='uxml'||reviewedCase?recomputeFittingMap(segments,fittingData,currentParams):fittingData, params: currentParams, ...(reviewedCase?{loadCases:reviewedCase.loadCases}:{}), importDiagnostics,
          namedCaseInputProfile:null,reviewedPtsNativeWeightProfile:null,sourceImportSnapshot:null,archivedSourceSketch:sketchSettings.archivedSourceSketch??null,sourceCustodyWitness:sketchSettings.sourceCustodyWitness??null,sourceCriticalHolds:sketchSettings.sourceCriticalHolds??[],sourceArchiveRequired:Boolean(sketchSettings.archivedSourceSketch?.document?.sourceModel),savedSketcherInput:null,sketcherOutOfDate:false,upstreamScopeWitness:sketchSettings.scopeWitness??null,sourceOrientationReceipt:sketchSettings.sourceOrientationReceipt??null,supportReviewReceipt:sketchSettings.supportReviewReceipt??null,
          sketcherInput: Number.isSafeInteger(sketchSettings.sourceModelRevision)
            ? { revision: sketchSettings.sourceModelRevision, scope: sketchSettings.analysisScope } : null,
          equipmentConfig: { connections: [] }, compatibility: null, activeTool: 'select', selectedNodeId: null, selectedSegmentIds: new Set(), snapNodeId: null, cameraViewMode: 'auto',
      });
      get().requestCamera('fit', 'iso');
      const previewOnly = sketchSettings.analysisScope === 'FULL_MODEL' && isLargeModel(Object.keys(nodes).length, segments.length);
      get().runAnalysis({ previewOnly: previewOnly || sketchSettings.deferRun === true });
  },

}));

installHistory(useAnalysisStore);

useAppStore.subscribe((state, previous) => {
  if(state.projectFrame.upAxis!==previous.projectFrame.upAxis){
    useAnalysisStore.setState({verticalAxis:state.projectFrame.upAxis});
    useAnalysisStore.getState().requestCamera?.('fit', 'iso');
    const calc=useAnalysisStore.getState();
    if(calc.segments.length){
      const mismatch=reviewFrameMismatch(calc);
      calc.invalidateAnalysis(mismatch?reviewFrameMessage:'Project up-axis changed. Run again on the current inputs.',
        {upstream:mismatch&&Boolean(calc.sketcherInput)});
    }
  }
  if (state.engineeringDefaults !== previous.engineeringDefaults) {
    if(unitOnlyChange(state.engineeringDefaults,previous.engineeringDefaults)){
      useAnalysisStore.setState({unitSystem:toAnalysisUnitSystem(state.engineeringDefaults.projectUnitSystem)});
      return;
    }
    useAnalysisStore.getState().syncDefaultsFromAppStore({ previousDefaults: previous.engineeringDefaults });
    const calc=useAnalysisStore.getState();
    if(calc.segments.length)calc.invalidateAnalysis('Engineering settings changed. Run again on the current inputs.');
  }
});

useSketchStore.subscribe((state,previous)=>{
  if(state.modelRevision===previous.modelRevision)return;
  const calc=useAnalysisStore.getState();
  if(!calc.sketcherInput||calc.sketcherOutOfDate||calc.sketcherInput.revision===state.modelRevision)return;
  try{
    if(witnessMatchesSketch(state,calc.upstreamScopeWitness,calc.verticalAxis))return;
  }catch{/* Non-reproducible scope is not safe to run from the old projection. */}
  calc.invalidateAnalysis('Upstream Sketcher inputs changed. Re-send the current system to run again.',{upstream:true});
});

// Setters which run synchronously replace the receipt in the same turn. If an
// external update does not run the model, prevent older results staying current.
useAnalysisStore.subscribe((state,previous)=>{
  const receipt=state.inputReceipt;
  if(!receipt||!['running','current'].includes(receipt.status)||!changedAnalysisFields(state,previous))return;
  queueMicrotask(()=>{
    const live=useAnalysisStore.getState();
    if(live.inputReceipt===receipt)live.invalidateAnalysis('Engineering inputs changed. Run again on the current inputs.');
  });
});

// PLACEHOLDERS
export function joinSegments(segId1, segId2) { console.warn('[GC3D] PLACEHOLDER: joinSegments() called but not implemented'); return null; }
export function addNode(pos, type) { console.warn('[GC3D] PLACEHOLDER: addNode() called but not implemented'); return null; }
export function editProperty(segId, propName, newValue) { console.warn('[GC3D] PLACEHOLDER: editProperty() called but not implemented'); return null; }
export function exportToCAESAR(format) { console.warn('[GC3D] PLACEHOLDER: exportToCAESAR() called but not implemented'); return null; }
export function importFromCSV(csvText) { console.warn('[GC3D] PLACEHOLDER: importFromCSV() called but not implemented'); return null; }
export function undoAction() { console.warn('[GC3D] PLACEHOLDER: undoAction() called but not implemented'); return null; }
export function redoAction() { console.warn('[GC3D] PLACEHOLDER: redoAction() called but not implemented'); return null; }
