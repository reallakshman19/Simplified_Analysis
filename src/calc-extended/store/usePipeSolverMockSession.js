import { useMemo } from 'react';
import { create } from 'zustand';
import { useAppStore } from '../../store/appStore.js';
import { DEFAULT_ENGINEERING_SETTINGS, hashEngineeringSettings, normalizeEngineeringDefaults } from '../../data/engineeringDefaults/defaults.js';
import { resolveEngineeringSettings } from '../../core/settings/resolveEngineeringSettings.js';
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
      appDefaults: structuredClone(normalizeEngineeringDefaults(app.getResolvedEngineeringSettings())),
      report: app.activeReportContext,
      review: app.reportReviewState,
      stale: app.resultsStale,
    };
    const inputs = structuredClone(fixture.inputs);
    const settings = structuredClone(normalizeEngineeringDefaults({
      ...DEFAULT_ENGINEERING_SETTINGS,
      projectUnitSystem: 'imperial',
      rackFrictionFactor: inputs.frictionFactor ?? inputs.globalInputs?.frictionFactor ?? inputs.inputs?.frictionFactor ?? DEFAULT_ENGINEERING_SETTINGS.rackFrictionFactor,
      shortDropLimit_ft: inputs.shortDropLimit_ft ?? DEFAULT_ENGINEERING_SETTINGS.shortDropLimit_ft,
      allowableStressPsi: fixture.engineInput?.constraints?.maxStress ?? inputs.constraints?.maxStress ?? inputs.globalSettings?.allowableStressPsi ?? DEFAULT_ENGINEERING_SETTINGS.allowableStressPsi,
      defaultSpacingFt: inputs.globalSettings?.defaultSpacingFt ?? DEFAULT_ENGINEERING_SETTINGS.defaultSpacingFt,
      ...(inputs.pipe?.material ? { defaultMaterial: inputs.pipe.material } : {}),
      ...(Number.isFinite(inputs.pipe?.tInstall) ? { defaultInstallTemp_F: inputs.pipe.tInstall } : {}),
      ...(Number.isFinite(inputs.pipe?.tOperate) ? { defaultOperateTemp_F: inputs.pipe.tOperate } : {}),
      ...(Number.isFinite(inputs.pipe?.corrosionAllowance) ? { corrosionAllowance_in: inputs.pipe.corrosionAllowance } : {}),
      ...(Number.isFinite(inputs.pipe?.millTolerance) ? { millTolerance_pct: inputs.pipe.millTolerance } : {}),
    }));
    set({ fixture, subtab, project, settings });
    useExtendedStore.getState().setMethodology(methodology);
    app.clearActiveReportContext();
    app.markResultsStale();
    if (subtab === 'workspace') {
      useRvmWorkspaceStore.getState().importWorkspacePackage(inputs, `mock:${fixture.id}`);
    } else if (subtab === '2d') {
      useExtendedStore.setState({
        inputs: inputs.pipe,
        constraints: fixture.engineInput?.constraints ?? { maxStress: settings.allowableStressPsi },
        manual2DProfile: { shape: inputs.shape, geometry: { ...project.extended.manual2DProfile.geometry, ...inputs.geometry } },
        pulledSettings: structuredClone(settings),
        results: null,
        isMockSession: true,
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
        isMockSession: true,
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
    const currentAppDefaults = structuredClone(normalizeEngineeringDefaults(app.getResolvedEngineeringSettings()));
    const defaultsChanged = hashEngineeringSettings(currentAppDefaults) !== hashEngineeringSettings(project.appDefaults);
    if (restoreReport) useAppStore.setState({
      activeReportContext: project.report,
      reportReviewState: project.review,
      resultsStale: project.stale || defaultsChanged,
    });
    else if (defaultsChanged) app.markResultsStale();
    useExtendedStore.getState().pullDefaultsSnapshot(currentAppDefaults, {
      previousSnapshot: project.appDefaults,
    });
    usePipeRackStore.getState().syncDefaultsFromAppStore({
      previousDefaults: project.appDefaults,
    });
    if (defaultsChanged) {
      if (useExtendedStore.getState().results) {
        const { anchors } = useExtendedStore.getState();
        useExtendedStore.setState({
          results: null,
          calculationStatus: anchors.anchor1 && anchors.anchor2 && anchors.anchor1 !== anchors.anchor2 ? 'READY' : 'AWAITING_ANCHORS',
        });
      }
      if (usePipeRackStore.getState().results) {
        usePipeRackStore.setState({ results: null });
      }
    }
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

/** Return isolated mock fixture settings when active, or resolved project defaults otherwise. */
export function usePipeSolverSettings() {
  const project = useAppStore(state => state.engineeringDefaults);
  const settings = usePipeSolverMockSession(state => state.settings);
  return useMemo(
    () => (settings
      ? structuredClone({ ...DEFAULT_ENGINEERING_SETTINGS, ...settings })
      : resolveEngineeringSettings(project)),
    [project, settings]
  );
}

/** Add mock provenance to the regular report input without changing its geometry. */
export function pipeSolverReportInput(input, fixture) {
  return fixture ? { ...input, fixtureId: fixture.id, configuration: fixture.label, isBenchmarkMock: true } : input;
}
