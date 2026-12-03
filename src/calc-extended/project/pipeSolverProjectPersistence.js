import { useAppStore } from '../../store/appStore.js';
import { deepFreeze } from '../../benchmarking/tabBenchmarkContracts.js';
import { downloadTextFile, readFileAsText } from '../../core/pcfx/pcfxFileUtils.js';
import { sanitizeFilename } from '../../reporting/reportExportUtils.js';
import { normalizeEngineeringDefaults } from '../../data/engineeringDefaults/defaults.js';
import { usePipeRackStore } from '../../piperack/store/usePipeRackStore.js';
import { useExtendedStore, computeExtendedStatus } from '../store/useExtendedStore.js';
import { useRvmWorkspaceStore } from '../store/useRvmWorkspaceStore.js';
import { usePipeSolverMockSession } from '../store/usePipeSolverMockSession.js';
import {
  PIPE_SOLVER_PROJECT_SCHEMA_VERSION,
  buildPipeSolverProjectSnapshot,
  parseAndValidatePipeSolverProject,
} from './pipeSolverProjectCodec.js';

const EMPTY_CANONICAL_GEOMETRY = Object.freeze({
  schemaVersion: 'canonical-geometry-v1',
  nodes: [],
  segments: [],
  source: 'pcf',
  unit: 'mm',
  diagnostics: [],
  summary: { componentCount: 0, nodeCount: 0, segmentCount: 0 },
  valid: true,
});

function cloneMutable(value) {
  return structuredClone(value);
}

/** Build and validate the current Pipe Solver project snapshot across all stores. */
export function exportPipeSolverProjectSnapshot() {
  return buildPipeSolverProjectSnapshot({
    appState: useAppStore.getState(),
    extendedState: useExtendedStore.getState(),
    pipeRackState: usePipeRackStore.getState(),
    rvmWorkspaceState: useRvmWorkspaceStore.getState(),
    mockSessionState: usePipeSolverMockSession.getState(),
  });
}

/** Format a deterministic project filename based on active project variant and methodology. */
export function makePipeSolverProjectFilename(snapshot) {
  const variant = sanitizeFilename(snapshot?.projectVariant || 'project');
  const method = sanitizeFilename(snapshot?.methodology || 'FLUOR').toLowerCase();
  return `pipe-solver-${variant}-${method}-${PIPE_SOLVER_PROJECT_SCHEMA_VERSION}.json`;
}

/**
 * Parse, validate, and atomically restore a Pipe Solver project file across stores.
 * Invalid payloads leave every store, mock session, setting, and report untouched.
 */
export function importPipeSolverProjectSnapshot(rawInput) {
  let project;
  try {
    project = parseAndValidatePipeSolverProject(rawInput);
  } catch (error) {
    return {
      ok: false,
      project: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  // Clear any active mock session cleanly after validation succeeds without restoring displaced project over the import.
  if (usePipeSolverMockSession.getState().fixture || usePipeSolverMockSession.getState().project) {
    usePipeSolverMockSession.setState({ fixture: null, subtab: null, project: null, settings: null });
  }

  const canonicalRef = project.geometry.canonicalGeometry
    ? cloneMutable(project.geometry.canonicalGeometry)
    : cloneMutable(EMPTY_CANONICAL_GEOMETRY);
  const analysisPayloadClone = project.imported2D.analysisPayload
    ? cloneMutable(project.imported2D.analysisPayload)
    : null;
  const defaults = normalizeEngineeringDefaults(project.settings);

  const frozenHistory = Object.freeze(
    project.reportEvidence.reportHistory.map((rev) => deepFreeze(cloneMutable(rev)))
  );

  useAppStore.setState((state) => ({
    engineeringDefaults: cloneMutable(defaults),
    canonicalGeometry: canonicalRef,
    activeCanonicalGeometry: canonicalRef,
    geometryDiagnostics: cloneMutable(canonicalRef.diagnostics || []),
    analysisPayload: analysisPayloadClone,
    currentBenchmarkMock: null,
    activeReportContext: null,
    reportReviewState: Object.freeze({
      runId: null,
      preparedBy: '',
      checkedBy: '',
      approvedBy: '',
      checkerNotes: '',
      issueStatus: 'DRAFT',
      issueType: 'SCREENING_ISSUE',
    }),
    resultsStale: true,
    reportHistory: frozenHistory,
    reportContextSequence: Math.max(state.reportContextSequence || 0, project.reportEvidence.reportContextSequence || 0),
    reportRevisionSequence: Math.max(state.reportRevisionSequence || 0, project.reportEvidence.reportRevisionSequence || 0),
  }));

  const extendedNodes = cloneMutable(project.extended.nodes);
  const extendedSegments = cloneMutable(project.extended.segments);
  const extendedAnchors = cloneMutable(project.extended.anchors);
  const { calculationStatus } = computeExtendedStatus(extendedNodes, extendedSegments, extendedAnchors);

  useExtendedStore.setState((state) => ({
    activeSubTab: project.activeSubTab,
    methodology: project.methodology,
    isMockSession: false,
    pulledSettings: cloneMutable(defaults),
    manual2DProfile: cloneMutable(project.extended.manual2DProfile),
    imported2D: {
      analysisPayload: useAppStore.getState().analysisPayload,
      anchors: cloneMutable(project.imported2D.anchors),
      specConfirmed: Boolean(project.imported2D.specConfirmed),
    },
    nodes: extendedNodes,
    segments: extendedSegments,
    anchors: extendedAnchors,
    inputs: cloneMutable(project.extended.inputs),
    vessel: cloneMutable(project.extended.vessel),
    boundaryMovement: cloneMutable(project.extended.boundaryMovement),
    constraints: cloneMutable(project.extended.constraints),
    importSummary: project.extended.importSummary ? cloneMutable(project.extended.importSummary) : null,
    importDiagnostics: cloneMutable(project.extended.importDiagnostics || []),
    importedCanonicalGeometry: useAppStore.getState().activeCanonicalGeometry,
    calculationStatus,
    results: null,
    projectLoadSequence: (state.projectLoadSequence || 0) + 1,
  }));

  usePipeRackStore.setState({
    isMockSession: false,
    globalSettings: cloneMutable(project.pipeRack.globalSettings),
    structuralSettings: cloneMutable(project.pipeRack.structuralSettings),
    lines: cloneMutable(project.pipeRack.lines),
    sectionLayout: project.pipeRack.sectionLayout ? cloneMutable(project.pipeRack.sectionLayout) : null,
    isSectionCreatorOpen: false,
    results: null,
    logStream: [`[PROJECT] Opened ${PIPE_SOLVER_PROJECT_SCHEMA_VERSION} (${project.projectVariant}).`],
  });

  if (project.workspace) {
    useRvmWorkspaceStore.getState().importWorkspacePackage(
      cloneMutable(project.workspace),
      project.workspace.importSource || 'project-file'
    );
  } else {
    useRvmWorkspaceStore.getState().clearWorkspace();
  }

  return { ok: true, project, error: null };
}

/** Save the validated project snapshot as a local `.json` file download. */
export function downloadPipeSolverProjectFile() {
  const snapshot = exportPipeSolverProjectSnapshot();
  const filename = makePipeSolverProjectFilename(snapshot);
  const content = `${JSON.stringify(snapshot, null, 2)}\n`;
  downloadTextFile(filename, content, 'application/json');
  return { filename, snapshot };
}

/** Read and import a browser `File` selected via Open Project without partially mutating stores. */
export async function openPipeSolverProjectFile(file) {
  if (!file) {
    return { ok: false, project: null, error: 'No project file selected.' };
  }
  const text = typeof file.text === 'function' ? await file.text() : await readFileAsText(file);
  return importPipeSolverProjectSnapshot(text);
}
