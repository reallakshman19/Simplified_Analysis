import {DEFAULT_PROJECT_FRAME,normalizeProjectFrame,sourceOrientation} from '../core/geometry/projectFrame.js';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { pcfToCanonicalGeometry } from '../core/geometry/adapters/pcfToCanonicalGeometry.js';
import { DEFAULT_TAB_ID, isSimplifiedTabId } from '../config/uiTabs.js';
import { selectCanonicalSegments } from '../core/geometry/adapters/selectCanonicalSegments.js';
import { readFiniteNumber } from '../core/solvers/readFiniteNumber.js';
import { buildBenchmarkLoadState } from '../benchmarking/benchmarkLaunch.js';
import { deepFreeze } from '../benchmarking/tabBenchmarkContracts.js';
import { DEFAULT_ENGINEERING_SETTINGS, hashEngineeringSettings, normalizeEngineeringDefaults } from '../data/engineeringDefaults/defaults.js';
import { resolveEngineeringSettings } from '../core/settings/resolveEngineeringSettings.js';
import { buildReportPayload } from '../reporting/buildReportPayload.js';
import { createReportRevision, evaluateReportIssueEligibility, REPORT_ISSUE_STATUS, REPORT_ISSUE_TYPE } from '../reporting/reportIssueWorkflow.js';

const emptyCanonicalGeometry = Object.freeze({
  schemaVersion: 'canonical-geometry-v1',
  nodes: [],
  segments: [],
  source: 'pcf',
  unit: 'mm',
  diagnostics: [],
  summary: { componentCount: 0, nodeCount: 0, segmentCount: 0 },
  valid: true,
});


const emptySimplified2D = Object.freeze({
  schemaVersion: 'simplified-2d-v1',
  source: 'none',
  plane: 'XY',
  nodes: {},
  segments: [],
  diagnostics: [],
  warnings: [],
  summary: { nodeCount: 0, segmentCount: 0, geometryType: 'EMPTY' },
});

const emptyTransform2D = Object.freeze({
  schemaVersion: 'transform-2d-v1',
  source: 'none',
  plane: 'XY',
  segments2D: [],
  diagnostics: [],
  summary: { segmentCount: 0 },
});

const buildCanonicalSafe = (components, source = 'pcf') => {
  try {
    return pcfToCanonicalGeometry(Array.isArray(components) ? components : [], { source, unit: 'mm' });
  } catch (error) {
    return {
      ...emptyCanonicalGeometry,
      source,
      valid: false,
      diagnostics: [{
        severity: 'error',
        code: 'CANONICAL_BUILD_FAILED',
        message: error instanceof Error ? error.message : String(error),
        data: {},
      }],
      summary: { componentCount: Array.isArray(components) ? components.length : 0, nodeCount: 0, segmentCount: 0, errorCount: 1 },
    };
  }
};

/** Pair the Viewer display components with their calculation geometry and clear the previous selection. */
const replaceViewerGeometry = (components, canonicalGeometry) => ({
  components,
  canonicalGeometry,
  activeCanonicalGeometry: canonicalGeometry,
  geometryDiagnostics: canonicalGeometry.diagnostics || [],
  selectedIds: new Set(),
  resultsStale: true, currentBenchmarkMock: null, analysisPayload: null,
});

const newReportReviewState = (runId) => Object.freeze({
  runId,
  preparedBy: '',
  checkedBy: '',
  approvedBy: '',
  checkerNotes: '',
  issueStatus: REPORT_ISSUE_STATUS.DRAFT,
  issueType: REPORT_ISSUE_TYPE.SCREENING_ISSUE,
});

export const useAppStore = create(persist((set, get) => ({
  projectFrame: DEFAULT_PROJECT_FRAME,
  nextSourceOrientation: null,
  supportMapperRequested:false,
  supportRules:[],
  setSupportRules:rules=>set(s=>s.supportRules===rules?s:{supportRules:rules}),
  setProjectFrame: value => set(state=>{
    const frame=normalizeProjectFrame(value);
    if(frame.upAxis===state.projectFrame.upAxis&&frame.lengthUnit===state.projectFrame.lengthUnit)return state;
    const newAxis=frame.upAxis!==state.projectFrame.upAxis;
    return {projectFrame:frame,...(newAxis?{nextSourceOrientation:null,resultsStale:true}:{})};
  }),
  armSourceOrientation: axis => set(state=>({nextSourceOrientation:axis?sourceOrientation(axis,state.projectFrame.upAxis):null})),
  consumeSourceOrientation: expected => set(state=>state.nextSourceOrientation===expected?{nextSourceOrientation:null}:state),
  activeTab: DEFAULT_TAB_ID,
  setActiveTab: (tab) => set({ activeTab: isSimplifiedTabId(tab) ? tab : DEFAULT_TAB_ID }),


  engineeringDefaults: { ...DEFAULT_ENGINEERING_SETTINGS },
  resultsStale: false,
  currentBenchmarkMock: null,
  getResolvedEngineeringSettings: () => resolveEngineeringSettings(get().engineeringDefaults),
  setEngineeringDefault: (key, value) => set((state) => Object.is(state.engineeringDefaults[key], value) ? state : ({
    engineeringDefaults: { ...state.engineeringDefaults, [key]: value },
    resultsStale: key === 'projectUnitSystem' ? state.resultsStale : true
  })),
  setEngineeringDefaults: (patch) => set((state) => ({
    engineeringDefaults: { ...state.engineeringDefaults, ...(patch || {}) },
    resultsStale: true
  })),
  markResultsStale: () => set({ resultsStale: true }),
  clearResultsStale: () => set({ resultsStale: false }),
  loadBenchmarkMock: (mock) => set(buildBenchmarkLoadState(mock)),
  clearBenchmarkMock: () => set({ currentBenchmarkMock: null, analysisPayload: null, resultsStale: true }),


  components: [],
  canonicalGeometry: emptyCanonicalGeometry,
  activeCanonicalGeometry: emptyCanonicalGeometry,
  transform2dPayload: emptyTransform2D,
  simplifiedGeometry: emptySimplified2D,
  sketcherGeometry: emptyCanonicalGeometry,
  geometryDiagnostics: [],
  setCanonicalGeometry: (canonicalGeometry) => set({
    canonicalGeometry: canonicalGeometry || emptyCanonicalGeometry,
    activeCanonicalGeometry: canonicalGeometry || emptyCanonicalGeometry,
    geometryDiagnostics: canonicalGeometry?.diagnostics || [],
    resultsStale: true, currentBenchmarkMock: null, analysisPayload: null,
  }),
  setActiveCanonicalGeometry: (canonicalGeometry) => set({
    activeCanonicalGeometry: canonicalGeometry || emptyCanonicalGeometry,
    geometryDiagnostics: canonicalGeometry?.diagnostics || [],
    resultsStale: true, currentBenchmarkMock: null, analysisPayload: null,
  }),
  setTransform2DPayload: (payload) => set({ transform2dPayload: payload || emptyTransform2D }),
  setSimplifiedGeometry: (payload) => set({ simplifiedGeometry: payload || emptySimplified2D }),
  setSketcherGeometry: (canonicalGeometry) => set({
    sketcherGeometry: canonicalGeometry || emptyCanonicalGeometry,
    activeCanonicalGeometry: canonicalGeometry || emptyCanonicalGeometry,
    geometryDiagnostics: canonicalGeometry?.diagnostics || [],
    resultsStale: true, currentBenchmarkMock: null, analysisPayload: null,
  }),
  setComponents: (comps) => {
    const components = Array.isArray(comps) ? comps : [];
    set(replaceViewerGeometry(components, buildCanonicalSafe(components, 'pcf')));
  },
  setViewerSketchGeometry: (components, canonicalGeometry) => set({
    ...replaceViewerGeometry(components, canonicalGeometry),
    sketcherGeometry: canonicalGeometry,
  }),
  getSelectedComponents: () => {
    const state = get();
    return state.components.filter((component) => state.selectedIds.has(component.id));
  },
  getSelectedCanonicalGeometry: () => {
    const state = get();
    return selectCanonicalSegments(state.canonicalGeometry, state.selectedIds);
  },

  pcfText: '',
  setPcfText: (pcfText) => set({ pcfText }),

  updateComponentAttribute: (index, field, value) => set((state) => {
    if (state.canonicalGeometry.source === 'sketcher') return state;
    const components = state.components.map((component, componentIndex) => {
      if (componentIndex !== index) return component;
      return {
        ...component,
        attributes: {
          ...(component.attributes || {}),
          [field]: value,
        },
      };
    });
    const canonicalGeometry = buildCanonicalSafe(components, 'pcf');
    return { components, canonicalGeometry, activeCanonicalGeometry: canonicalGeometry, geometryDiagnostics: canonicalGeometry.diagnostics || [], resultsStale: true, currentBenchmarkMock: null, analysisPayload: null };
  }),
  updateComponentPoint: (index, ptIndex, prop, value) => set((state) => {
    const point = state.components[index]?.points?.[ptIndex];
    const coordinate = readFiniteNumber(value);
    if (state.canonicalGeometry.source === 'sketcher' || !['x', 'y', 'z'].includes(prop) || !point || coordinate === null || point[prop] === coordinate) return state;
    const components = state.components.map((component, componentIndex) => {
      if (componentIndex !== index) return component;
      const points = component.points.map((componentPoint, pointIndex) => (
        pointIndex === ptIndex ? { ...componentPoint, [prop]: coordinate } : componentPoint
      ));
      return { ...component, points };
    });
    const canonicalGeometry = buildCanonicalSafe(components, 'pcf');
    return { components, canonicalGeometry, activeCanonicalGeometry: canonicalGeometry, geometryDiagnostics: canonicalGeometry.diagnostics || [], resultsStale: true, currentBenchmarkMock: null, analysisPayload: null };
  }),

  selectedIds: new Set(),
  toggleSelection: (id) => {
    set((state) => {
      const newSelected = new Set(state.selectedIds);
      if (newSelected.has(id)) {
        newSelected.delete(id);
      } else {
        newSelected.add(id);
      }
      return { selectedIds: newSelected };
    });
  },
  clearSelection: () => set({ selectedIds: new Set() }),

  // 3D to 2D Transformation states
  transformMode: 'Auto', // default fallback
  setTransformMode: (mode) => set({ transformMode: mode }),

  // Mapping of geometry tab names (e.g. 'UNIFIED', 'GEO1') to their specific transform modes
  tabTransformModes: { UNIFIED: 'Auto' },
  setTabTransformMode: (tabName, mode) => set((state) => ({
    tabTransformModes: { ...state.tabTransformModes, [tabName]: mode },
  })),

  // Store the active geometry tab in the TransformTab so controls can access it
  activeGeoTab: 'UNIFIED',
  setActiveGeoTab: (tabName) => set({ activeGeoTab: tabName }),

  smart2DConversionEnabled: true,
  setSmart2DConversionEnabled: (enabled) => set({ smart2DConversionEnabled: enabled }),

  processParams: {
    deltaT: 148.9,
    od: 273.05,
    E: 199948,
    alpha: 0.00001116,
    Sa: 137.9,
    I: 66896169,
  },
  setProcessParams: (newParams) => set((state) => ({
    processParams: { ...state.processParams, ...newParams },
  })),

  materialMapping: {}, // Map 3D CA material attributes to 2D Bundle Material names
  updateMaterialMapping: (caMaterial, bundleMaterial) => set((state) => ({
    materialMapping: { ...state.materialMapping, [caMaterial]: bundleMaterial },
  })),

  // Debug/Datatable stages
  processingStages: {
    stage1: [], // Selected 3D Data
    stage2: [], // 3D-to-2D Conversion Intermediate Data
  },
  setProcessingStage: (stageName, data) => set((state) => ({
    processingStages: { ...state.processingStages, [stageName]: data },
  })),

  // Store the actual 2D payload to send to the analysis canvas
  analysisPayload: null,
  setAnalysisPayload: (payload) => set({ analysisPayload: payload, currentBenchmarkMock: null, resultsStale: true }),

  // Store batch of geometries for analysis
  batchAnalysisData: [],
  setBatchAnalysisData: (batch) => set({ batchAnalysisData: batch }),

  // Active report context from calculations
  activeReportContext: null,
  reportContextSequence: 0,
  setActiveReportContext: (context) => {
    if (!context) {
      get().clearActiveReportContext();
      return null;
    }
    set((state) => {
      const createdSequence = state.reportContextSequence + 1;
      const runId = `run-${createdSequence}`;
      const settings = context.settings ?? normalizeEngineeringDefaults(state.engineeringDefaults);
      return {
        activeReportContext: deepFreeze(structuredClone({
          ...context, settings, settingsHash: hashEngineeringSettings(settings), createdSequence, runId,
        })),
        reportReviewState: newReportReviewState(runId),
        resultsStale: false,
        reportContextSequence: createdSequence,
      };
    });
    return get().activeReportContext;
  },
  clearActiveReportContext: () => set({ activeReportContext: null, reportReviewState: newReportReviewState(null) }),

  // Report review and issue workflow
  reportReviewState: newReportReviewState(null),
  reportHistory: Object.freeze([]),
  reportRevisionSequence: 0,
  updateReportReviewState: (updates, expectedRunId) => set((state) => {
    const runId = state.activeReportContext?.runId;
    if (!runId || (expectedRunId !== undefined && expectedRunId !== runId)) return state;
    return { reportReviewState: Object.freeze({ ...state.reportReviewState, ...updates, runId }) };
  }),
  // Validate the current run and capture all artifacts before consuming the next revision number.
  saveReportRevision: (runId, renderRevision) => {
    let savedRevision = null;
    set((state) => {
      const { activeReportContext, resultsStale, reportReviewState } = state;
      if (!runId || activeReportContext?.runId !== runId || reportReviewState.runId !== runId) return state;

      const { preparedBy, checkedBy, approvedBy, checkerNotes, issueStatus, issueType } = reportReviewState;
      if (resultsStale && [REPORT_ISSUE_STATUS.CHECKED, REPORT_ISSUE_STATUS.ISSUED].includes(issueStatus)) return state;
      const reviewerChecker = { preparedBy, checkedBy, approvedBy, checkerNotes };
      const reportPayload = buildReportPayload(activeReportContext, resultsStale);
      const eligibility = evaluateReportIssueEligibility({
        activeReportContext,
        reportPayload,
        resultsStale,
        targetStatus: issueStatus,
        issueType,
        reviewerChecker,
        benchmarkCertificationRequired: activeReportContext.settings?.benchmarkCertificationRequired === true,
      });
      const allowed = issueStatus === REPORT_ISSUE_STATUS.ISSUED ? eligibility.canIssue
        : issueStatus === REPORT_ISSUE_STATUS.CHECKED ? eligibility.canCheck
          : [REPORT_ISSUE_STATUS.DRAFT, REPORT_ISSUE_STATUS.VOID].includes(issueStatus) && eligibility.canSaveDraft;
      if (!allowed) return state;

      const sequence = state.reportRevisionSequence + 1;
      const revision = deepFreeze(createReportRevision({ activeReportContext, reportPayload, reviewerChecker, issueStatus, issueType, sequence, eligibility }));
      const { markdown, html, jsonSnapshot, pcfxDebug } = renderRevision({ revision, reportPayload, activeReportContext });
      savedRevision = deepFreeze(structuredClone({ ...revision, markdown, html, jsonSnapshot, pcfxDebug }));
      return {
        reportHistory: Object.freeze([savedRevision, ...state.reportHistory].slice(0, 50)),
        reportRevisionSequence: sequence,
      };
    });
    return savedRevision;
  },
  clearReportHistory: () => set({ reportHistory: Object.freeze([]) }),
}), {
  name: 'simp-analysis-storage',
  partialize: (state) => ({ engineeringDefaults: state.engineeringDefaults, projectFrame:state.projectFrame, supportRules:state.supportRules }),
  merge: (persistedState, currentState) => ({
    ...currentState,
    engineeringDefaults: { ...currentState.engineeringDefaults, ...persistedState?.engineeringDefaults },
    projectFrame: normalizeProjectFrame(persistedState?.projectFrame),
    supportRules: Array.isArray(persistedState?.supportRules)?persistedState.supportRules:[],
  }),
}));

// Register pipe-component-data source providers so the resolution layer honors
// engineeringDefaults.pipeDataSource without import cycles (default stays the
// internal screening DB; switch via setEngineeringDefault('pipeDataSource',
// 'pipe-component-data')).
import { setPipeDataSourceProvider } from '../core/engineering-data/resolveEngineeringData.js';
import { setComponentDataSourceProvider } from '../core/component-data/resolveComponentDimensions.js';

const readPipeDataSource = () => useAppStore.getState().engineeringDefaults?.pipeDataSource;
setPipeDataSourceProvider(readPipeDataSource);
setComponentDataSourceProvider(readPipeDataSource);
