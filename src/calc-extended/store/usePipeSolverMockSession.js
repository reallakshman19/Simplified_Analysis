import { useMemo } from 'react';
import { create } from 'zustand';
import { useAppStore } from '../../store/appStore.js';
import { usePipeRackStore } from '../../piperack/store/usePipeRackStore.js';
import { useExtendedStore } from './useExtendedStore.js';
import { useRvmWorkspaceStore } from './useRvmWorkspaceStore.js';

/**
 * Run a Pipe Solver fixture through the regular view and stores. The session
 * holds the displaced in-memory values for return to the project.
 */
export const usePipeSolverMockSession = create((set, get) => ({
  fixture: null,
  subtab: null,
  project: null,
  settings: null,
  load: (subtab, fixture) => {
    const methodology = useExtendedStore.getState().methodology;
    get().restore();
    const app = useAppStore.getState();
    const project = {
      extended: useExtendedStore.getState(),
      rack: usePipeRackStore.getState(),
      workspace: useRvmWorkspaceStore.getState(),
      report: app.activeReportContext,
      review: app.reportReviewState,
      stale: app.resultsStale,
    };
    const inputs = structuredClone(fixture.inputs);
    const settings = {
      projectUnitSystem: 'imperial',
      rackFrictionFactor: inputs.frictionFactor ?? inputs.globalInputs?.frictionFactor ?? inputs.inputs?.frictionFactor ?? 0.3,
      shortDropLimit_ft: inputs.shortDropLimit_ft ?? 3,
    };
    set({ fixture, subtab, project, settings });
    useExtendedStore.getState().setMethodology(methodology);
    app.clearActiveReportContext();
    app.markResultsStale();
    if (subtab === 'workspace') {
      useRvmWorkspaceStore.getState().importWorkspacePackage(inputs, `mock:${fixture.id}`);
    } else if (subtab === '2d') {
      useExtendedStore.setState({
        inputs: inputs.pipe,
        manual2DProfile: { shape: inputs.shape, geometry: { ...project.extended.manual2DProfile.geometry, ...inputs.geometry } },
        results: null,
      });
    } else if (subtab === '3d') {
      useExtendedStore.getState().loadMockData(inputs);
    } else if (subtab === 'piperack') {
      usePipeRackStore.setState({
        lines: inputs.lines,
        globalSettings: inputs.globalSettings,
        structuralSettings: usePipeRackStore.getInitialState().structuralSettings,
        results: null,
        sectionLayout: null,
        isSectionCreatorOpen: false,
        logStream: [],
      });
    }
  },
  restore: () => {
    const { project, subtab } = get();
    if (!project) return;
    const app = useAppStore.getState();
    const restoreReport = !app.activeReportContext || app.activeReportContext.input?.isBenchmarkMock;
    const activeSubTab = useExtendedStore.getState().activeSubTab;
    set({ fixture: null, subtab: null, project: null, settings: null });
    useExtendedStore.setState({ ...project.extended, activeSubTab, results: null });
    useExtendedStore.setState({ results: project.extended.results, calculationStatus: project.extended.calculationStatus });
    usePipeRackStore.setState({ ...project.rack, results: null });
    usePipeRackStore.setState({ results: project.rack.results });
    if (subtab === 'workspace') {
      useRvmWorkspaceStore.setState(project.workspace);
    }
    if (restoreReport) useAppStore.setState({
      activeReportContext: project.report,
      reportReviewState: project.review,
      resultsStale: project.stale,
    });
  },
}));

// Leaving for Reports preserves the mock context so it can be inspected or
// exported. A project navigation or new input ends the session.
useAppStore.subscribe((state, previous) => {
  if (!usePipeSolverMockSession.getState().project) return;
  const projectChanged = state.activeCanonicalGeometry !== previous.activeCanonicalGeometry
    || state.analysisPayload !== previous.analysisPayload
    || state.currentBenchmarkMock !== previous.currentBenchmarkMock;
  const leftPipeSolver = state.activeTab !== previous.activeTab
    && !['simpAnalysis', 'reports'].includes(state.activeTab);
  if (projectChanged || leftPipeSolver) {
    usePipeSolverMockSession.getState().restore();
    if (projectChanged) useAppStore.getState().markResultsStale();
  }
});

/** Merge fixture settings with project settings for calculations and reports. */
export function usePipeSolverSettings() {
  const project = useAppStore(state => state.engineeringDefaults);
  const settings = usePipeSolverMockSession(state => state.settings);
  return useMemo(() => settings ? { ...project, ...settings } : project, [project, settings]);
}

/** Add mock provenance to the regular report input without changing its geometry. */
export function pipeSolverReportInput(input, fixture) {
  return fixture ? { ...input, fixtureId: fixture.id, configuration: fixture.label, isBenchmarkMock: true } : input;
}
