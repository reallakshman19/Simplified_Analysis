import {useSketchStore} from '../../sketcher/SketcherStore.js';
import {canonicalGeometryToSketcher} from '../../core/geometry/adapters/sketcherToCanonicalGeometry.js';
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

function importFailure(error) {
  return { ok: false, project: null, error: error instanceof Error ? error.message : String(error) };
}

/** Build and validate the current Pipe Solver project snapshot across all stores. */
export function exportPipeSolverProjectSnapshot() {
  const extended=useExtendedStore.getState();
  const engineering=extended.engineeringProject;
  const geometry=engineering?useSketchStore.getState().exportToCanonicalGeometry():null;
  return buildPipeSolverProjectSnapshot({
    appState: useAppStore.getState(),
    extendedState: engineering?{...extended,engineeringProject:{...engineering,geometry}}:extended,
    pipeRackState: usePipeRackStore.getState(),
    rvmWorkspaceState: useRvmWorkspaceStore.getState(),
    mockSessionState: usePipeSolverMockSession.getState(),
  });
}

/** Format a deterministic project filename based on active project variant and methodology. */
export function makePipeSolverProjectFilename(snapshot) {
  const variant = sanitizeFilename(snapshot?.projectVariant || 'project');
  const method = sanitizeFilename(snapshot?.methodology || 'GUIDED_CANTILEVER').toLowerCase();
  return `pipe-solver-${variant}-${method}-${PIPE_SOLVER_PROJECT_SCHEMA_VERSION}.json`;
}

/**
 * Parse, validate, and atomically restore a Pipe Solver project file across stores.
 * Invalid payloads leave every store, mock session, setting, and report untouched.
 */
export function importPipeSolverProjectSnapshot(rawInput) {
  let project;
  let next;
  try {
    project = parseAndValidatePipeSolverProject(rawInput);
    const canonical = structuredClone(project.geometry.canonicalGeometry ?? EMPTY_CANONICAL_GEOMETRY);
    const analysisPayload = structuredClone(project.imported2D.analysisPayload);
    const { displayUnitSystem, settingsHash, ...engineeringDefaults } = project.settings;
    const normalizedDefaults = normalizeEngineeringDefaults(engineeringDefaults);
    const { workspace } = project;
    const { reportHistory, lastReportContextMeta, reportContextSequence, reportRevisionSequence } = project.reportEvidence;
    const extended = structuredClone(project.extended);
    const { calculationStatus } = computeExtendedStatus(extended.nodes, extended.segments, extended.anchors);
    const { globalSettings, structuralSettings, lines, sectionLayout } = structuredClone(project.pipeRack);
    next = {
      app: {
        engineeringDefaults: structuredClone(normalizedDefaults),
        canonicalGeometry: canonical,
        activeCanonicalGeometry: canonical,
        geometryDiagnostics: canonical.diagnostics ?? [],
        analysisPayload,
        currentBenchmarkMock: null,
        activeReportContext: null,
        reportReviewState: useAppStore.getInitialState().reportReviewState,
        resultsStale: true,
        reportHistory: deepFreeze(structuredClone(reportHistory)),
        reportContextSequence: Math.max(useAppStore.getState().reportContextSequence, reportContextSequence),
        reportRevisionSequence: Math.max(useAppStore.getState().reportRevisionSequence, reportRevisionSequence),
      },
      extended: {
        ...extended,
        engineeringProject: extended.engineeringProject??null,
        activeSubTab: project.activeSubTab,
        methodology: project.methodology,
        isMockSession: false,
        pulledSettings: structuredClone(normalizedDefaults),
        imported2D: {
          analysisPayload,
          anchors: structuredClone(project.imported2D.anchors),
          specConfirmed: project.imported2D.specConfirmed,
        },
        syncedCanonicalGeometry: canonical,
        savedReportContextMeta: structuredClone(lastReportContextMeta),
        calculationStatus,
        results: null,
        projectLoadSequence: useExtendedStore.getState().projectLoadSequence + 1,
      },
      rack: {
        isMockSession: false,
        globalSettings,
        structuralSettings,
        lines,
        sectionLayout,
        isSectionCreatorOpen: false,
        results: null,
        spatialProjectResult:null,
        logStream: [`[PROJECT] Opened ${PIPE_SOLVER_PROJECT_SCHEMA_VERSION} (${project.projectVariant}).`],
      },
      workspace: workspace ? {
        status: 'ready',
        workspace,
        summary: workspace.summary,
        lastError: '',
        lastImportSource: workspace.importSource,
      } : useRvmWorkspaceStore.getInitialState(),
    };
  } catch (error) {
    return importFailure(error);
  }

  const previousApp = useAppStore.getState();
  const stores = [
    [useAppStore, previousApp, next.app],
    [useExtendedStore, useExtendedStore.getState(), next.extended],
    [usePipeRackStore, usePipeRackStore.getState(), next.rack],
    [useRvmWorkspaceStore, useRvmWorkspaceStore.getState(), next.workspace],
    ...(next.extended.engineeringProject?.geometry?[ [useSketchStore,useSketchStore.getState(),{...canonicalGeometryToSketcher(next.extended.engineeringProject.geometry), ...(Number.isFinite(next.extended.engineeringProject.geometry.summary?.designTemperature_F)?{designTemperature:next.extended.engineeringProject.geometry.summary.designTemperature_F}:{} )}] ]:[]),
  ];
  const previousMock = usePipeSolverMockSession.getState();
  try {
    // Discard displaced mock snapshots before publishing the project geometry.
    usePipeSolverMockSession.setState({ fixture: null, subtab: null, project: null, settings: null });
    for (const [store, , state] of stores) store.setState(state);
    if(next.extended.engineeringProject?.geometry){useAppStore.setState({sketcherGeometry:next.extended.engineeringProject.geometry,...(['equipment','spatial-frame'].includes(project.activeSubTab)?{activeCanonicalGeometry:next.extended.engineeringProject.geometry,geometryDiagnostics:next.extended.engineeringProject.geometry.diagnostics??[]}:{} )});useSketchStore.getState().triggerAutoCenter();}
  } catch (error) {
    const restore = (store, state) => {
      try {
        store.setState(state, true);
      } catch {
        // Zustand updates memory before notifying listeners or writing settings to storage.
      }
    };
    for (const [store, state] of stores) restore(store, state);
    // Restoring input stores can mark the report stale. Restore the previous report last.
    restore(useAppStore, previousApp);
    restore(usePipeSolverMockSession, previousMock);
    return importFailure(error);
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
