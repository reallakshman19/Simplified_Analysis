import { applySupportBatch } from './workspace/batchSupports.js';
import { segmentTransaction } from './workspace/segmentTransaction.js';
import { installHistory } from './store/history.js';
import { splitPoint } from './view/supportTool.js';
import { useAdvancedView } from './advanced/viewStore.js';
import { useViewOptions } from './view/viewOptions.js';
import { unitOnlyChange } from './advanced/units.js';
import { create } from 'zustand';
import { getSIFData } from './GC3DSIFEngine.js';
import { getMaterialProperties } from '../utils/materialUtils.js';
import { resolveEffectivePipeSection } from '../core/solvers/gc3d/GC3DCalcEngine.js';
import { useAppStore } from '../store/appStore.js';
import { SUPPORT_LOAD_METHODS, VERTICAL_AXES } from './solvers/supportLoadMethods.js';
import { isNozzleLoadBasis } from './solvers/nozzleLoadBases.js';
import { DEFAULT_WEIGHT_SETTINGS } from './solvers/weightDefaults.js';
import { EXPANSION_RULES } from '../core/solvers/gc3d/expansionRules.js';
import { CALC_METHODS, FORCE_CONVENTIONS, DEFAULT_FORCE_CONVENTION, defaultIgnoreShortDrops } from '../core/solvers/gc3d/calcMethods.js';
import { createRunAnalysis, withRunsPaused } from './store/runAnalysis.js';
import { applySupportEdit } from './store/supportEdits.js';
import { canMarkRigid, closesRigidLoop, rigidSplitMass } from './model/rigidMembers.js';
import { insertCatalogRigid } from './model/catalogRigid.js';
import { explicitFlags } from './model/supportPresets.js';
import { DEFAULT_LOAD_CASES, applyLoadCaseEdit } from './model/loadCases.js';
import { DEFAULT_CODE_BASIS, normalizeCodeBasis } from './model/codeAllowables.js';
import { DEFAULT_FLANGE_CHECK, applyFlangeEdit } from './model/flangeCheck.js';
import { normalizeEquipmentConfig } from './model/equipmentConfig.js';
import { BEAM_ELEMENT_FEA_SETTINGS, usesBeamElementFEA } from './model/solverWorkflow.js';
import { DEFAULT_MODES, normalizeModes } from './model/modesSettings.js';
import { startModes } from './store/runModes.js';
import { resolvePipeDimensions } from '../core/geometry/pipeSchedules.js';
import { canonicalToGC3D } from '../core/geometry/adapters/canonicalToGC3D.js';
import { readFiniteNumber } from '../core/solvers/readFiniteNumber.js';
import { resolveEngineeringSettings } from '../core/settings/resolveEngineeringSettings.js';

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
    expansionRule: 'ANCHOR_NET', // owner, 2026-12-07: net between anchors by default; total run stays selectable
    forceConvention: DEFAULT_FORCE_CONVENTION, // owner, 2026-12-07: keep 12EI and 3EI, 12EI by default
    ignoreShortDrops: defaultIgnoreShortDrops(BEAM_ELEMENT_FEA_SETTINGS.calcMethod),
    frictionFactor: 0.3,
    lumpedResult: null,
    nozzleChecks: null,
    verticalAxis: 'Z',
    weightDefaults: { ...DEFAULT_WEIGHT_SETTINGS },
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
    params: {
      deltaT_F: Math.max(0, designTemp_F - installTemp_F),
      installTemp_F,
      designTemp_F,
      E_psi: 27000000,
      alpha_in_in_F: 6.72e-6,
      Sc_psi,
      Sh_psi,
      f,
      Sa_psi: computeAllowableSa(f, Sc_psi, Sh_psi),
      corrosionAllowance_in: resolved.corrosionAllowance_in,
      millTolerance_pct: resolved.millTolerance_pct,
    },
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
    analysisRevision: 0, // runs so far (store/runAnalysis.js)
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
    useAdvancedView.setState({runs:[null,null],comparePaint:false,modeId:null});useViewOptions.setState({resultCase:null,stressCategory:null,context:null,hoverTip:null,picture:null,pictureMessage:'',animateThermal:false});
    useAdvancedView.getState().resetVisibility();useAdvancedView.getState().setPoint(0,null);useAdvancedView.getState().setPoint(1,null);
    const clearSelection = { selectedSegmentIds: new Set(), selectedNodeId: null, snapNodeId: null, propertyEditWarnings: [] };
    if (project?.kind === 'legacy-pipe-solver-preview') {
      const imported = withRunsPaused(() => get().importFromCanonicalGeometry(project.geometry));
      if (!imported) return false;
      set({ compatibility: project.compatibility, ...clearSelection });
      get().runAnalysis();
      return true;
    }
    if (project?.kind === 'calc3d') {
      const { nodes, segments, fittingData } = project.model;
      set({
        nodes, segments, fittingData, params: { ...get().params, ...project.params }, ...project.settings,
        ...(project.weightDefaults ? { weightDefaults: { ...DEFAULT_WEIGHT_SETTINGS, ...project.weightDefaults } } : {}),
        loadCases: project.loadCases || { ...DEFAULT_LOAD_CASES },
        codeBasis: project.codeBasis || { ...DEFAULT_CODE_BASIS },
        flangeCheck: project.flangeCheck || { ...DEFAULT_FLANGE_CHECK, perFlange: {} },
        equipmentConfig: normalizeEquipmentConfig(project.equipmentConfig),
        compatibility: project.compatibility ?? null,
        modes: normalizeModes(project.modes), modesResult: null,
        importDiagnostics: [], ...clearSelection,
      });
      get().requestCamera('fit', 'iso');
      get().runAnalysis();
      return true;
    }
    if (project?.kind !== 'legacy-3d') return false;
    set({ ...project.settings, loadCases: { ...DEFAULT_LOAD_CASES }, codeBasis: { ...DEFAULT_CODE_BASIS }, flangeCheck: { ...DEFAULT_FLANGE_CHECK, perFlange: {} }, equipmentConfig: { connections: [] }, compatibility: null, modes: { ...DEFAULT_MODES }, modesResult: null });
    // One run at the end, not one inside importFromSketcher and another below (S1).
    withRunsPaused(() => get().importFromSketcher(project.sketch.nodes, project.sketch.segments));
    const { params, segments, nodes, fittingData } = get();
    if (!segments.length) return false;
    const merged = { ...params, ...project.params };
    const props = getMaterialProperties(segments[0].material, (merged.designTemp_F - 32) * 5 / 9, null, null);
    const nextParams = {
      ...merged,
      ...(Number(props?.E) > 0 ? { E_psi: Number(props.E) / 0.00689476, alpha_in_in_F: Number(props.alpha) / 1.8 } : {}),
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

    const nextParams = {
      ...state.params,
      Sc_psi,
      Sh_psi,
      Sa_psi: computeAllowableSa(state.params.f, Sc_psi, Sh_psi),
      installTemp_F,
      designTemp_F,
      deltaT_F: Math.max(0, designTemp_F - installTemp_F),
      corrosionAllowance_in,
      millTolerance_pct,
    };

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
  setExpansionRule: (rule) => {
    if (!EXPANSION_RULES.some((r) => r.id === rule)) return;
    set({ expansionRule: rule }); get().runAnalysis();
  },
  setCalcMethod: (method) => {
    if (!CALC_METHODS.some((m) => m.id === method)) return;
    set({ calcMethod: method, ignoreShortDrops: defaultIgnoreShortDrops(method) }); get().runAnalysis();
  },
  useBeamElementFEA: () => {
    const state = get();
    if (state.compatibility?.mode === 'preview' || usesBeamElementFEA(state)) return;
    set({ ...BEAM_ELEMENT_FEA_SETTINGS, flangeCheck: { ...state.flangeCheck, basis: 'LOAD_CASES_PCD' } });
    get().runAnalysis();
  },
  convertLegacyGeometry: () => {
    const state = get();
    if (state.compatibility?.mode !== 'preview') return;
    const defaults = buildInitialAnalysisState();
    const material = state.segments[0]?.material;
    const props = material ? getMaterialProperties(material, (defaults.params.designTemp_F - 32) * 5 / 9, null, null) : null;
    const params = Number(props?.E) > 0 ? { ...defaults.params, E_psi: Number(props.E) / 0.00689476, alpha_in_in_F: Number(props.alpha) / 1.8 } : defaults.params;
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
    set({ verticalAxis: axis }); get().requestCamera('fit', 'iso'); get().runAnalysis();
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
  setModes: (patch) => set({ modes: normalizeModes({ ...get().modes, ...patch }) }),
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
      const merged = { ...s.params, ...p };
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
    const {patch,changedCount,warnings}=segmentTransaction(get(),segIds,updates,engineeringBatch,{fittingDataForSegment,getMaterialProperties,computeAllowableSa});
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

  runAnalysis: createRunAnalysis(set, get),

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

    const tempC = (params.designTemp_F - 32) * 5 / 9;
    const material = segments[0].material;
    const props = material ? getMaterialProperties(material, tempC, null, null) : null;
    const materialParams = Number(props?.E) > 0
      ? {
          E_psi: Number(props.E) / 0.00689476,
          alpha_in_in_F: Number(props.alpha) / 1.8,
          Sa_psi: computeAllowableSa(params.f, params.Sc_psi, params.Sh_psi),
        }
      : {};
    const nextParams = { ...params, ...materialParams };
    set({
      nodes,
      segments,
      fittingData: recomputeFittingMap(segments, fittingData, nextParams),
      importDiagnostics: diagnostics,
      equipmentConfig: { connections: [] },
      compatibility: null,
      params: nextParams,
      selectedSegmentIds: new Set(),
      selectedNodeId: null,
      snapNodeId: null,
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
  importFromUxmlResult: ({ geometry, supportExtras = {} }) => {
    let ok = false;
    withRunsPaused(() => {
      ok = get().importFromCanonicalGeometry(geometry);
      if (!ok) return;
      const nodes = { ...get().nodes };
      for (const [id, extra] of Object.entries(supportExtras)) if (nodes[id]) nodes[id] = { ...nodes[id], ...extra };
      set({ nodes });
    });
    if (ok) get().runAnalysis();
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

      // Convert sketcher nodes — preserve type (anchor, elbow, tee, free)
      Object.entries(sketchNodes).forEach(([id, node]) => {
          const nodeProps = node.properties || {};

          nodes[id] = {
              pos: node.pos,
              type: node.type || 'free',
              label: node.label || id,
              support: node.support || null,
              frictionFactor: node.support?.frictionFactor ?? node.frictionFactor ?? null,

              // Slice D — support/restraint property contract fields
              supportType: node.supportType || nodeProps.supportType || node.type || '',
              // Only the flags that were set; the support type's preset fills the rest (S4a).
              restraint: explicitFlags(node.restraint || nodeProps.restraint || {}),
              spring_N_per_mm: node.spring_N_per_mm ?? nodeProps.spring_N_per_mm ?? null,
              gap_mm: node.gap_mm ?? nodeProps.gap_mm ?? null,
              supportTag: textOrEmpty(node.supportTag || nodeProps.supportTag),
              rawProperties: { ...nodeProps },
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

          const material = textOrEmpty(props.material) || textOrEmpty(seg.material) || get().config.defaultMaterial;
          const materialDensity_kg_m3 = readFiniteNumber(props.materialDensity_kg_m3);
          const ratingClass = finiteOrNull(props.ratingClass) ?? finiteOrNull(props.rating);
          const designTemperature_C = finiteOrNull(props.designTemperature_C);
          const designPressure_barg = finiteOrNull(props.designPressure_barg);
          const fluidDensity_kg_m3 = readFiniteNumber(props.fluidDensity_kg_m3);
          const insulationThickness_mm = readFiniteNumber(props.insulationThickness_mm);
          const insulationDensity_kg_m3 = readFiniteNumber(props.insulationDensity_kg_m3);
          const componentWeight_kg = readFiniteNumber(props.componentWeight_kg);
          const componentLength_mm = finiteOrNull(props.componentLength_mm);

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
          
          if (compType === 'PIPE' || compType === 'FITTING_LEG') {
              if (node1Type === 'elbow' || node2Type === 'elbow') compType = 'ELBOW';
              else if (node1Type === 'tee' || node2Type === 'tee') compType = 'TEE';
          }

          const gcSeg = {
              id: seg.id || `S${idx}`,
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
              nodes[id] = { ...node, type: 'anchor' };
          }
      });

      // Apply global settings (Design Temperature)
      const currentParams = { ...get().params };
      if (sketchSettings.designTemperature) {
          currentParams.designTemp_F = sketchSettings.designTemperature;
          currentParams.deltaT_F = Math.max(0, sketchSettings.designTemperature - (currentParams.installTemp_F ?? 70));
      }

      set({ nodes, segments, fittingData, params: currentParams, importDiagnostics: [], equipmentConfig: { connections: [] }, compatibility: null, selectedNodeId: null, selectedSegmentIds: new Set(), snapNodeId: null });
      get().requestCamera('fit', 'iso');
      get().runAnalysis();
  },

}));

installHistory(useAnalysisStore);

useAppStore.subscribe((state, previous) => {
  if (state.engineeringDefaults !== previous.engineeringDefaults) {
    if(unitOnlyChange(state.engineeringDefaults,previous.engineeringDefaults)){
      useAnalysisStore.setState({unitSystem:toAnalysisUnitSystem(state.engineeringDefaults.projectUnitSystem)});
      return;
    }
    useAnalysisStore.getState().syncDefaultsFromAppStore({ previousDefaults: previous.engineeringDefaults });
    if (useAnalysisStore.getState().overallResult !== null) {
      useAnalysisStore.setState({ legResults: [], nodeResults: [], criticalNode: null, overallResult: null });
    }
  }
});

// PLACEHOLDERS
export function joinSegments(segId1, segId2) { console.warn('[GC3D] PLACEHOLDER: joinSegments() called but not implemented'); return null; }
export function addNode(pos, type) { console.warn('[GC3D] PLACEHOLDER: addNode() called but not implemented'); return null; }
export function editProperty(segId, propName, newValue) { console.warn('[GC3D] PLACEHOLDER: editProperty() called but not implemented'); return null; }
export function exportToCAESAR(format) { console.warn('[GC3D] PLACEHOLDER: exportToCAESAR() called but not implemented'); return null; }
export function importFromCSV(csvText) { console.warn('[GC3D] PLACEHOLDER: importFromCSV() called but not implemented'); return null; }
export function undoAction() { console.warn('[GC3D] PLACEHOLDER: undoAction() called but not implemented'); return null; }
export function redoAction() { console.warn('[GC3D] PLACEHOLDER: redoAction() called but not implemented'); return null; }
