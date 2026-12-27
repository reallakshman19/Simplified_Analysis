import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  DEFAULT_ENGINEERING_SETTINGS,
  REPORT_TIMESTAMP_POLICIES,
  hashEngineeringSettings,
  normalizeEngineeringDefaults,
} from '../src/data/engineeringDefaults/defaults.js';
import { resolveEngineeringSettings } from '../src/core/settings/resolveEngineeringSettings.js';
import { useAppStore } from '../src/store/appStore.js';
import { useExtendedStore } from '../src/calc-extended/store/useExtendedStore.js';
import { usePipeRackStore } from '../src/piperack/store/usePipeRackStore.js';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { useSketchStore } from '../src/sketcher/SketcherStore.js';
import { useRvmWorkspaceStore } from '../src/calc-extended/store/useRvmWorkspaceStore.js';
import { usePipeSolverMockSession } from '../src/calc-extended/store/usePipeSolverMockSession.js';
import { createDiagnostic, addWarning } from '../src/core/geometry/geometryDiagnostics.js';
import { log, sessionLog } from '../src/utils/logger.js';
import { PIPE_SOLVER_WORKSPACE_PACKAGE, PIPE_SOLVER_MOCKS } from '../src/calc-extended/mocks/pipeSolverMocks.js';
import { publishActiveReportContext } from '../src/reporting/publishActiveReportContext.js';
import { buildReportPayload } from '../src/reporting/buildReportPayload.js';
import {
  createEngineeringCalculationReport,
  createReportJsonSnapshot,
  renderMarkdownCalculationSheet,
} from '../src/reporting/index.js';
import { renderHtmlPrintCalculationSheet } from '../src/reporting/reportExportUtils.js';
import { createCalculationReport } from '../src/core/reporting/createCalculationReport.js';
import { L_Bend_GM } from '../src/calc-extended/mocks/mock-data.js';
import { classifySimplified2DGeometry } from '../src/core/solvers/simplified2d/classify2DGeometry.js';
import { solveSimplified2D } from '../src/core/solvers/simplified2d/solveSimplified2D.js';
import { evaluateKelloggElasticCenterLoop } from '../src/core/solvers/simplified2d/solveLoop.js';
import { solveOffset } from '../src/core/solvers/simplified2d/solveOffset.js';
import { canonicalToSimplified2D } from '../src/core/geometry/adapters/canonicalToSimplified2D.js';
import { calcLoopFromSpreadsheet } from '../public/spl2-bundle/js/spl2/spl2_loop_algo.js';
import { STATUS_RANK } from '../src/engineering-methods/statusSeverity.js';
import { validateSolverResultContract } from '../src/core/solvers/certification/solverResultContract.js';
import { lookupMethod } from '../src/engineering-methods/methodRegistry.js';
import { getFormula } from '../src/engineering-methods/formulaTrace.js';
import { sectionProperties } from '../src/core/solvers/gc3d/GC3DCalcEngine.js';
import { unreinforcedTeeSIF, getSIFData } from '../src/core/solvers/gc3d/GC3DSIFEngine.js';
import { solveGC3D } from '../src/solvers/3d/solveGC3D.js';
import { solveBranchScreening } from '../src/core/solvers/branch/solveBranchScreening.js';
import { solveByTopologyRouterSync } from '../src/core/solvers/routing/solveByTopologyRouter.js';

function resetAllStores() {
  usePipeSolverMockSession.getState().restore();
  useAppStore.setState({
    engineeringDefaults: { ...DEFAULT_ENGINEERING_SETTINGS },
    resultsStale: false,
    activeReportContext: null,
    currentBenchmarkMock: null,
  });
  useExtendedStore.getState().reset();
  usePipeRackStore.getState().reset();
  useAnalysisStore.getState().syncDefaultsFromAppStore({ force: true });
  useSketchStore.setState({ nodes: {}, segments: [], workingPlane: 'XY', workingElevation: 0 });
  useSketchStore.getState().syncDefaultsFromAppStore({ force: true });
}

test('Phase 1: DEFAULT_ENGINEERING_SETTINGS and getResolvedEngineeringSettings provide a single frozen contract', () => {
  resetAllStores();
  for (const key of [
    'allowableStressPsi',
    'defaultInstallTemp_F',
    'defaultOperateTemp_F',
    'corrosionAllowance_in',
    'millTolerance_pct',
    'defaultMaterial',
    'defaultSpacingFt',
  ]) {
    assert.ok(Object.hasOwn(DEFAULT_ENGINEERING_SETTINGS, key), `missing default key ${key}`);
  }

  useAppStore.getState().setEngineeringDefaults({
    projectUnitSystem: 'metric',
    allowableStressPsi: 18500,
    shortDropLimit_ft: 2.5,
  });

  const resolved = useAppStore.getState().getResolvedEngineeringSettings();
  assert.equal(Object.isFrozen(resolved), true);
  assert.equal(resolved.projectUnitSystem, 'metric');
  assert.equal(resolved.displayUnitSystem, 'metric');
  assert.equal(resolved.allowableStressPsi, 18500);
  assert.equal(resolved.shortDropLimit_ft, 2.5);
  assert.throws(() => { resolved.allowableStressPsi = 99999; }, TypeError);

  const fallbackResolved = resolveEngineeringSettings({
    allowableStressPsi: -10,
    millTolerance_pct: 120,
    projectUnitSystem: 'invalid',
  });
  assert.equal(fallbackResolved.allowableStressPsi, DEFAULT_ENGINEERING_SETTINGS.allowableStressPsi);
  assert.equal(fallbackResolved.millTolerance_pct, DEFAULT_ENGINEERING_SETTINGS.millTolerance_pct);
  assert.equal(fallbackResolved.projectUnitSystem, 'imperial');
  assert.deepEqual(Object.keys(normalizeEngineeringDefaults({ extra: 1 })).includes('extra'), false);
});

test('Phase 1: settings updates propagate to Calc Extended, Pipe Rack, and 3D Analysis stores without static unitSystem divergence', () => {
  resetAllStores();

  assert.equal(Object.hasOwn(useExtendedStore.getState(), 'unitSystem'), false);
  assert.equal(useExtendedStore.getState().getUnitSystem(), 'Imperial');
  assert.equal(useAnalysisStore.getState().getUnitSystem(), 'imperial');

  useAppStore.getState().setEngineeringDefaults({
    projectUnitSystem: 'metric',
    allowableStressPsi: 16500,
    defaultInstallTemp_F: 60,
    defaultOperateTemp_F: 420,
    corrosionAllowance_in: 0.0625,
    millTolerance_pct: 12.5,
    defaultMaterial: 'Austenitic Stainless Steel 18 Cr 8 Ni',
    rackFrictionFactor: 0.45,
    defaultSpacingFt: 3.5,
    shortDropLimit_ft: 4.0,
    pipeDataSource: 'pipe-component-data',
    materialDataSource: 'custom-screening-db',
  });

  const extended = useExtendedStore.getState();
  assert.equal(extended.getUnitSystem(), 'Metric');
  assert.equal(extended.constraints.maxStress, 16500);
  assert.equal(extended.inputs.frictionFactor, 0.45);
  assert.equal(extended.inputs.tInstall, 60);
  assert.equal(extended.inputs.tOperate, 420);
  assert.equal(extended.inputs.corrosionAllowance, 0.0625);
  assert.equal(extended.inputs.millTolerance, 12.5);
  assert.equal(extended.inputs.material, 'Austenitic Stainless Steel 18 Cr 8 Ni');

  const rack = usePipeRackStore.getState();
  assert.equal(rack.globalSettings.allowableStressPsi, 16500);
  assert.equal(rack.globalSettings.defaultSpacingFt, 3.5);

  const analysis = useAnalysisStore.getState();
  assert.equal(analysis.getUnitSystem(), 'si');
  assert.equal(analysis.unitSystem, 'si');
  assert.equal(analysis.params.Sc_psi, 16500);
  assert.equal(analysis.params.installTemp_F, 60);
  assert.equal(analysis.params.designTemp_F, 420);
  assert.equal(analysis.params.deltaT_F, 360);
  assert.equal(analysis.config.shortDropLimit_ft, 4.0);
  assert.equal(analysis.config.pipeDataSource, 'pipe-component-data');
  assert.equal(analysis.config.materialDataSource, 'custom-screening-db');
  assert.equal(analysis.config.defaultMaterial, 'Austenitic steels (TP304, 310, 316, 321, 347)');

  // 2D view uses store/settings instead of hardcoded 20000
  const view2dSource = fs.readFileSync(path.join(process.cwd(), 'src/calc-extended/components/Bundle2DSolverView.jsx'), 'utf8');
  assert.equal(view2dSource.includes('constraints: { maxStress: 20000 }'), false);
});

test('Phase 1: runtime stores, splits, logs, diagnostics, and RVM imports avoid wall-clock Date calls', () => {
  resetAllStores();

  // 1. AnalysisStore splitSegment determinism
  useAnalysisStore.setState({
    nodes: { A: { pos: [0, 0, 0], type: 'anchor' }, B: { pos: [1200, 0, 0], type: 'anchor' } },
    segments: [{ id: 'S1', startNode: 'A', endNode: 'B', axis: 'X', length_in: 47.24, od_in: 8.625, wt_in: 0.322 }],
    splitCounter: 0,
  });
  useAnalysisStore.getState().splitSegment('S1', 0.5);
  const stateAfterSplit = useAnalysisStore.getState();
  assert.ok(stateAfterSplit.nodes.N_split_0);
  assert.ok(stateAfterSplit.segments.some((seg) => seg.id === 'S_0_1'));
  assert.ok(stateAfterSplit.segments.some((seg) => seg.id === 'S_0_2'));
  assert.equal(stateAfterSplit.splitCounter, 1);

  // 2. PipeRack deterministic logs & exportState
  usePipeRackStore.getState().pushLog('First rack message');
  usePipeRackStore.getState().applySmartTierFix();
  const rackLog = usePipeRackStore.getState().logStream;
  assert.match(rackLog[0], /^\[rack-000\] First rack message$/);
  assert.match(rackLog[1], /^\[rack-001\] \[SYSTEM\] Applied Smart Tier Fix algorithm\.$/);
  const exportedNoTs = usePipeRackStore.getState().exportState();
  assert.equal(Object.hasOwn(exportedNoTs, 'exportedAt'), false);
  const exportedWithTs = usePipeRackStore.getState().exportState({ timestamp: 'fixed-ts' });
  assert.equal(exportedWithTs.exportedAt, 'fixed-ts');

  // 3. Logger deterministic sequence stamps
  const startLen = sessionLog.length;
  log('info', 'TEST', 'Deterministic log entry');
  assert.match(sessionLog[startLen].ts, /^log-\d{4}$/);

  // 4. geometryDiagnostics deterministic tags
  const diagsA = [];
  const diagsB = [];
  addWarning(diagsA, 'TEST_CODE', 'Same warning');
  addWarning(diagsB, 'TEST_CODE', 'Same warning');
  assert.deepEqual(diagsA, diagsB);
  assert.equal(createDiagnostic('WARN', 'C', 'M').timestamp, 'diag-0001');

  // 5. RVM workspace store deterministic import timestamp
  useRvmWorkspaceStore.getState().clearWorkspace();
  useRvmWorkspaceStore.getState().importWorkspacePackage(PIPE_SOLVER_WORKSPACE_PACKAGE, 'unit-test');
  const firstImport = useRvmWorkspaceStore.getState().workspace.importedAt;
  assert.equal(firstImport, '2026-06-23T00:00:00.000Z');
  const withoutCapturedAt = structuredClone(PIPE_SOLVER_WORKSPACE_PACKAGE);
  delete withoutCapturedAt.source.capturedAt;
  useRvmWorkspaceStore.getState().clearWorkspace();
  useRvmWorkspaceStore.getState().importWorkspacePackage(withoutCapturedAt, 'unit-test');
  assert.equal(useRvmWorkspaceStore.getState().workspace.importedAt, 'import-0001');

  // 6. Wall time is confined to export metadata and monotonic time to display timing.
  // Solver inputs, output, and saved model state must stay independent of both.
  const reporting = path.normalize('src/reporting/index.js');
  const viewClock = path.normalize('src/3d-analysis/view/viewClock.js');
  // Decodes a date stored in the database; it does not read the clock.
  const accdbReader = path.normalize('src/vendors/accdb-reader/accdb-reader.mjs');
  // The exact isolated PTS vendor includes opt-in monotonic telemetry only.
  // The SA adapter's strict settings allowlist refuses profileExecution, and
  // its worker parity suite checks deterministic outputs. Keep Date.now
  // prohibited and permit performance.now only at these pinned vendor files.
  const ptsLoadCases = path.normalize('src/vendors/pts-iso3d/src/iso3d/solvers/engine/frame/loadCases.js');
  const ptsFrame = path.normalize('src/vendors/pts-iso3d/src/iso3d/solvers/engine/frame/solveSpatialFrame.js');
  const allowedClockReads = [
    ['Date.now()', []],
    ['new Date(', [reporting, viewClock, accdbReader]],
    ['performance.now()', [viewClock, ptsLoadCases, ptsFrame]],
  ];
  const vendorPrefix = path.normalize('src/vendors/pcd');
  const offending = [];
  function scan(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = path.normalize(path.relative(process.cwd(), full));
      if (entry.isDirectory()) {
        scan(full);
      } else if (/\.(js|jsx|mjs|cjs)$/.test(entry.name) && !entry.name.includes('.test.') && !entry.name.includes('.spec.')) {
        if (rel.startsWith(vendorPrefix)) continue;
        const text = fs.readFileSync(full, 'utf8');
        if (allowedClockReads.some(([call, paths]) => text.includes(call) && !paths.includes(rel))) {
          offending.push(rel);
        }
      }
    }
  }
  scan(path.join(process.cwd(), 'src'));
  assert.deepEqual(offending, []);
});

test('Phase 1: report context hashes match SettingsTab, mock sessions isolate overrides, and 3D unit delegation roundtrips', () => {
  resetAllStores();

  useAppStore.getState().setEngineeringDefaults({
    projectUnitSystem: 'metric',
    allowableStressPsi: 17500,
  });

  // publishActiveReportContext hash matches SettingsTab contract hash (strips derived displayUnitSystem before hashing)
  const published = publishActiveReportContext({
    moduleId: '2d-simplified-stress-check',
    title: 'Hash parity check',
    input: {},
    result: { status: 'SCREENING_ONLY', methodId: 'GC_ANCHOR_GUIDE_3EI', formulaIds: ['GUIDED_CANTILEVER_F_3EID_OVER_L3'] },
  });
  assert.equal(published.settingsHash, hashEngineeringSettings(useAppStore.getState().engineeringDefaults));

  // Mock session protects mock constraints while project Settings edit runs
  const mock2d = PIPE_SOLVER_MOCKS['2d'][0];
  usePipeSolverMockSession.getState().load('2d', mock2d);
  assert.equal(useExtendedStore.getState().isMockSession, true);
  assert.equal(useExtendedStore.getState().constraints.maxStress, 20000);
  useAppStore.getState().setEngineeringDefault('allowableStressPsi', 14000);
  assert.equal(useExtendedStore.getState().constraints.maxStress, 20000);
  usePipeSolverMockSession.getState().restore();
  assert.equal(useExtendedStore.getState().isMockSession, false);

  // AnalysisStore.setUnitSystem delegates through appStore so stores stay synchronized
  useAnalysisStore.getState().setUnitSystem('imperial');
  assert.equal(useAppStore.getState().engineeringDefaults.projectUnitSystem, 'imperial');
  assert.equal(useAnalysisStore.getState().unitSystem, 'imperial');
  assert.equal(useExtendedStore.getState().getUnitSystem(), 'Imperial');
});

test('Phase 1 Gap Review: SketcherStore syncs engineering defaults, applies material on draw_pipe, and avoids new Date()', () => {
  resetAllStores();

  const initialSketch = useSketchStore.getState();
  assert.equal(initialSketch.designTemperature, DEFAULT_ENGINEERING_SETTINGS.defaultOperateTemp_F);
  assert.equal(initialSketch.defaultMaterial, 'CARBON STEEL');
  assert.equal(initialSketch.pipeDataSource, DEFAULT_ENGINEERING_SETTINGS.pipeDataSource);
  assert.equal(initialSketch.projectUnitSystem, 'imperial');

  useAppStore.getState().setEngineeringDefaults({
    defaultOperateTemp_F: 480,
    defaultMaterial: 'Austenitic Stainless Steel 18 Cr 8 Ni',
    pipeDataSource: 'pipe-component-data',
    materialDataSource: 'custom-screening-db',
    projectUnitSystem: 'metric',
  });

  const syncedSketch = useSketchStore.getState();
  assert.equal(syncedSketch.designTemperature, 480);
  assert.equal(syncedSketch.defaultMaterial, 'STAINLESS STEEL');
  assert.equal(syncedSketch.pipeDataSource, 'pipe-component-data');
  assert.equal(syncedSketch.materialDataSource, 'custom-screening-db');
  assert.equal(syncedSketch.projectUnitSystem, 'metric');

  // Interactive draw_pipe uses synced Sketcher defaultMaterial
  syncedSketch.setActiveTool('draw_pipe');
  syncedSketch.handleInteractionClick({ x: 0, y: 0, z: 0 }, null, false, false);
  syncedSketch.handleInteractionClick({ x: 1000, y: 0, z: 0 }, null, false, false);
  assert.equal(useSketchStore.getState().segments.length, 1);
  assert.equal(useSketchStore.getState().segments[0].material, 'STAINLESS STEEL');

  // Explicit user override is preserved across unrelated appStore updates
  useSketchStore.getState().setDesignTemperature(450);
  useAppStore.getState().setEngineeringDefault('rackFrictionFactor', 0.4);
  assert.equal(useSketchStore.getState().designTemperature, 450);

  // Determinism: SketcherStore.js no longer references new Date() or Date.now()
  const sketcherSource = fs.readFileSync(path.join(process.cwd(), 'src/sketcher/SketcherStore.js'), 'utf8');
  assert.equal(sketcherSource.includes('new Date('), false);
  assert.equal(sketcherSource.includes('Date.now('), false);
});

test('Phase 1 Gap Review: Calc Extended Walled Garden isolates mocks and uses one-way cloned valve without appStore mutation', () => {
  resetAllStores();

  // useExtendedStore must not expose toggleUnitSystem that mutates appStore
  assert.equal(Object.hasOwn(useExtendedStore.getState(), 'toggleUnitSystem'), false);

  // Configure customized project settings BEFORE loading a mock
  useAppStore.getState().setEngineeringDefaults({
    projectUnitSystem: 'metric',
    allowableStressPsi: 14500,
    defaultMaterial: 'Austenitic Stainless Steel 18 Cr 8 Ni',
    corrosionAllowance_in: 0.125,
    millTolerance_pct: 12.5,
    shortDropLimit_ft: 6.5,
  });

  assert.equal(useExtendedStore.getState().getUnitSystem(), 'Metric');
  assert.notEqual(useExtendedStore.getState().pulledSettings, useAppStore.getState().engineeringDefaults);

  // Loading mock session must NOT leak customized user Settings into mock settings
  const mock2d = PIPE_SOLVER_MOCKS['2d'][0];
  usePipeSolverMockSession.getState().load('2d', mock2d);

  const mockSessionSettings = usePipeSolverMockSession.getState().settings;
  assert.equal(mockSessionSettings.projectUnitSystem, 'imperial');
  assert.equal(mockSessionSettings.defaultMaterial, DEFAULT_ENGINEERING_SETTINGS.defaultMaterial);
  assert.equal(mockSessionSettings.corrosionAllowance_in, DEFAULT_ENGINEERING_SETTINGS.corrosionAllowance_in);
  assert.equal(mockSessionSettings.millTolerance_pct, DEFAULT_ENGINEERING_SETTINGS.millTolerance_pct);
  assert.equal(mockSessionSettings.shortDropLimit_ft, 3);
  assert.equal(useExtendedStore.getState().getUnitSystem(), 'Imperial');

  // Changing appStore defaults while mock is active is gated off and does not alter or clear mock results
  useExtendedStore.setState({ results: { mockResult: true } });
  useAppStore.getState().setEngineeringDefault('allowableStressPsi', 12000);
  assert.equal(useExtendedStore.getState().constraints.maxStress, 20000);
  assert.deepEqual(useExtendedStore.getState().results, { mockResult: true });

  // Restoring exits mock isolation and applies changes made to appStore defaults cleanly
  usePipeSolverMockSession.getState().restore();
  assert.equal(useExtendedStore.getState().isMockSession, false);
  assert.equal(useExtendedStore.getState().constraints.maxStress, 12000);
  assert.equal(useExtendedStore.getState().getUnitSystem(), 'Metric');

  // Bundle2DSolverView should not sniff fixture.engineInput inside calculation execution
  const view2dSource = fs.readFileSync(path.join(process.cwd(), 'src/calc-extended/components/Bundle2DSolverView.jsx'), 'utf8');
  assert.equal(view2dSource.includes('fixture.engineInput'), false);
});

test('Phase 1 Gap Review: reportTimestampPolicy governs headers while preserving RPT-001 stableHash', () => {
  resetAllStores();
  assert.deepEqual(REPORT_TIMESTAMP_POLICIES, [
    'exclude-from-deterministic-hash',
    'omit-header-timestamp',
    'sequence-tag',
  ]);
  assert.equal(
    normalizeEngineeringDefaults({ reportTimestampPolicy: 'invalid-policy' }).reportTimestampPolicy,
    'exclude-from-deterministic-hash'
  );

  const rpt001 = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'benchmarks/fixtures/reporting/RPT-001.json'), 'utf8'));
  for (const policy of REPORT_TIMESTAMP_POLICIES) {
    const snap = createReportJsonSnapshot({
      reportPayload: { ...rpt001.input.reportPayload, reportTimestampPolicy: policy, createdSequence: 'seq-0001' },
    });
    assert.equal(snap.stableHash, 'd7e7d390', `hash drifted under policy ${policy}`);
  }

  useAppStore.getState().setEngineeringDefault('reportTimestampPolicy', 'omit-header-timestamp');
  const omittedCtx = publishActiveReportContext({
    moduleId: '2d-simplified-stress-check',
    title: 'Omit Policy Test',
    input: {},
    result: { status: 'SCREENING_ONLY', methodId: 'M', formulaIds: [] },
  });
  const omittedPayload = buildReportPayload(omittedCtx, false);
  const omittedReport = createEngineeringCalculationReport(omittedPayload);
  assert.equal(Object.hasOwn(omittedReport.header, 'generatedAt'), false);
  assert.equal(renderMarkdownCalculationSheet(omittedReport).includes('Generated timestamp:'), false);
  assert.equal(renderHtmlPrintCalculationSheet(omittedReport, '').includes('Generated Timestamp'), false);

  useAppStore.getState().setEngineeringDefault('reportTimestampPolicy', 'sequence-tag');
  const seqCtx = publishActiveReportContext({
    moduleId: '2d-simplified-stress-check',
    title: 'Sequence Policy Test',
    input: {},
    result: { status: 'SCREENING_ONLY', methodId: 'M', formulaIds: [] },
  });
  const seqPayload = buildReportPayload(seqCtx, false);
  const seqReport = createEngineeringCalculationReport(seqPayload);
  assert.equal(seqReport.header.generatedAt, seqCtx.createdSequence);
  assert.equal(renderMarkdownCalculationSheet(seqReport).includes(`Generated timestamp: ${seqCtx.createdSequence}`), true);
  assert.equal(renderHtmlPrintCalculationSheet(seqReport, '').includes(seqCtx.createdSequence), true);
});

test('Phase 1 Self-Check Repairs: DashboardView Walled Garden, mock restore staleness, Sketcher exportToComponents material, and createCalculationReport timestamp policy', () => {
  resetAllStores();

  // 1. The 3D Solver view (DashboardView) was retired in S9b: its model opens in 3D Calc. The
  //    store still keeps the pulled settings the 3D Solver used, for its projects and the lumped route.
  assert.equal(fs.existsSync(path.join(process.cwd(), 'src/calc-extended/components/DashboardView.jsx')), false);

  useExtendedStore.getState().loadMockData({ ...L_Bend_GM, shortDropLimit_ft: 4.5 });
  assert.equal(useExtendedStore.getState().pulledSettings.shortDropLimit_ft, 4.5);

  // 2. Exiting mock after changing Settings preserves resultsStale=true and clears stale pre-mock results
  resetAllStores();
  useExtendedStore.setState({ results: { preMock: true }, calculationStatus: 'CALCULATED' });
  usePipeRackStore.setState({ results: { preMockRack: true } });
  useAppStore.setState({ resultsStale: false });
  usePipeSolverMockSession.getState().load('2d', PIPE_SOLVER_MOCKS['2d'][0]);
  useAppStore.getState().setEngineeringDefault('shortDropLimit_ft', 5.5);
  usePipeSolverMockSession.getState().restore();
  assert.equal(useAppStore.getState().resultsStale, true);
  assert.equal(useExtendedStore.getState().results, null);
  assert.equal(usePipeRackStore.getState().results, null);
  assert.equal(useExtendedStore.getState().pulledSettings.shortDropLimit_ft, 5.5);

  // 3. Sketcher draw_pipe material survives GraphTranslator exportToComponents
  resetAllStores();
  useAppStore.getState().setEngineeringDefault('defaultMaterial', 'Austenitic Stainless Steel 18 Cr 8 Ni');
  const sketch = useSketchStore.getState();
  sketch.setActiveTool('draw_pipe');
  sketch.handleInteractionClick({ x: 0, y: 0, z: 0 }, null, false, false);
  sketch.handleInteractionClick({ x: 1000, y: 0, z: 0 }, null, false, false);
  const comps = useSketchStore.getState().exportToComponents();
  assert.equal(comps[0].attributes.MATERIAL, 'STAINLESS STEEL');
  const segEditorSrc = fs.readFileSync(path.join(process.cwd(), 'src/sketcher/SegmentEditorPanel.jsx'), 'utf8');
  assert.equal(segEditorSrc.includes('seg.material'), true);
  assert.equal(segEditorSrc.includes('seg.bore'), true);

  // 4. createCalculationReport forwards settings/reportTimestampPolicy (for RackResultsGrid exports)
  const omittedRackReport = createCalculationReport({
    title: 'Pipe Rack Test',
    module: 'piperack',
    result: { status: 'PASSED' },
    settings: { reportTimestampPolicy: 'omit-header-timestamp' },
  });
  assert.equal(Object.hasOwn(omittedRackReport.header, 'generatedAt'), false);
  const seqRackReport = createCalculationReport({
    title: 'Pipe Rack Seq Test',
    module: 'piperack',
    result: { status: 'PASSED' },
    settings: { reportTimestampPolicy: 'sequence-tag' },
    createdSequence: 'seq-rack-1',
  });
  assert.equal(seqRackReport.header.generatedAt, 'seq-rack-1');
  const rackGridSrc = fs.readFileSync(path.join(process.cwd(), 'src/piperack/components/RackResultsGrid.jsx'), 'utf8');
  assert.equal(rackGridSrc.includes('settings,'), true);
});

test('Phase 2 Gap 6: classify2DGeometry and solveSimplified2D enforce 3D Z-axis and non-planar guards', () => {
  const baseParams = { E: 28300000, od: 8.625, alpha: 6.72e-6, deltaT: 200, Sa: 20000 };

  // 1. Pure Z-axis leg must retain Z axis (not alias to X) and reject as SINGLE_LEG
  const zOnly = classifySimplified2DGeometry({
    segments: [{ id: 'SZ', start: [0, 0, 0], end: [0, 0, 120] }],
  });
  assert.equal(zOnly.geometryType, 'SINGLE_LEG');
  assert.equal(zOnly.isPlanar, true);
  assert.equal(zOnly.directions[0].axis, 'Z');
  assert.equal(zOnly.xCount, 0);
  assert.equal(zOnly.zCount, 1);
  const zOnlyRes = solveSimplified2D({ segments: [{ id: 'SZ', start: [0, 0, 0], end: [0, 0, 120] }] }, baseParams);
  assert.equal(zOnlyRes.status, 'NOT_QUALIFIED');

  // 2. Collinear straight run fails closed instead of returning false-positive L-shape PASS
  const straightRes = solveSimplified2D({
    segments: [
      { id: 'S1', start: [0, 0, 0], end: [120, 0, 0] },
      { id: 'S2', start: [120, 0, 0], end: [240, 0, 0] },
    ],
  }, baseParams);
  assert.equal(straightRes.results.classification.geometryType, 'STRAIGHT_RUN');
  assert.equal(straightRes.status, 'NOT_QUALIFIED');

  // 3. Planar vertical XZ L-bend is allowed and matches planar XY equivalent
  const xzRes = solveSimplified2D({
    segments: [
      { id: 'S1', start: [0, 0, 0], end: [240, 0, 0] },
      { id: 'S2', start: [240, 0, 0], end: [240, 0, 120] },
    ],
  }, baseParams);
  const xyRes = solveSimplified2D({
    segments: [
      { id: 'S1', start: [0, 0, 0], end: [240, 0, 0] },
      { id: 'S2', start: [240, 0, 0], end: [240, 120, 0] },
    ],
  }, baseParams);
  assert.equal(xzRes.results.classification.plane, 'XZ');
  assert.equal(xzRes.results.classification.isPlanar, true);
  assert.ok(Math.abs(xzRes.results.stats.Scalc - xyRes.results.stats.Scalc) < 1e-6);

  // 4. Non-planar 3D route spanning X, Y, and Z rejects with NON_PLANAR_3D / NOT_QUALIFIED
  const nonPlanarCls = classifySimplified2DGeometry({
    segments: [
      { id: 'S1', start: [0, 0, 0], end: [120, 0, 0] },
      { id: 'S2', start: [120, 0, 0], end: [120, 120, 0] },
      { id: 'S3', start: [120, 120, 0], end: [120, 120, 60] },
    ],
  });
  assert.equal(nonPlanarCls.geometryType, 'NON_PLANAR_3D');
  assert.equal(nonPlanarCls.isPlanar, false);
  assert.equal(nonPlanarCls.plane, null);
  const nonPlanarRes = solveSimplified2D({
    segments: [
      { id: 'S1', start: [0, 0, 0], end: [120, 0, 0] },
      { id: 'S2', start: [120, 0, 0], end: [120, 120, 0] },
      { id: 'S3', start: [120, 120, 0], end: [120, 120, 60] },
    ],
  }, baseParams);
  assert.equal(nonPlanarRes.methodId, 'SIMPLIFIED_2D_NON_PLANAR');
  assert.equal(nonPlanarRes.status, 'NOT_QUALIFIED');
  assert.ok(nonPlanarRes.diagnostics.some((d) => d.code === 'SIMPLIFIED_2D_NON_PLANAR'));
});

test('Phase 2 Gap 1: L, Z, Kellogg U-Loop, Offset, and Multi-Leg use distinct formulas and normalize length units', () => {
  const params = { E: 28300000, od: 10.75, t: 0.365, alpha: 6.7e-6, deltaT: 200, Sa: 20000 };

  // 1. Asymmetric Z-shape: La1=200 in, Lb=100 in, La2=100 in => L1^3 / L2^3 = 8 => distinct leg shares
  const zRes = solveSimplified2D({
    segments: [
      { id: 'S1', start: [0, 0], end: [200, 0] },
      { id: 'S2', start: [200, 0], end: [200, 100] },
      { id: 'S3', start: [200, 100], end: [300, 100] },
    ],
  }, params);
  assert.equal(zRes.methodId, 'SIMPLIFIED_2D_Z_SHAPE');
  assert.ok(Math.abs(zRes.results.stats.deltaB1_in / zRes.results.stats.deltaB2_in - 8) < 1e-9);
  assert.ok(Math.abs(zRes.results.stats.Sb_leg1 / zRes.results.stats.Sb_leg2 - 2) < 1e-9);
  const expectedOffsetStress = (3 * params.E * params.od * (300 * params.alpha * params.deltaT)) / (100 * 100);
  assert.ok(Math.abs(zRes.results.stats.Sb_offset - expectedOffsetStress) < 1e-6);

  // 2. Kellogg Elastic-Center U-Loop parity with spl2_loop_algo.js oracle
  const oracle = calcLoopFromSpreadsheet(325, 80, 25, 15, 10.75, 0.365, 28.3, 1.5, 20000);
  const kellogg = evaluateKelloggElasticCenterLoop({
    S_ft: 325, G_ft: 80, H_ft: 25, W_ft: 15,
    od_in: 10.75, t_in: 0.365, E_psi: 28300000, e_100ft: 1.5, Sa_psi: 20000,
  });
  for (const key of ['Fx', 'Fhot', 'Fz', 'Sa', 'Sb', 'max_stress']) {
    assert.ok(Math.abs(kellogg[key] - oracle[key]) < 1e-9, `Kellogg mismatch on ${key}`);
  }
  const loopNoThickness = solveSimplified2D({
    segments: [
      { id: 'S1', start: [0, 0], end: [120, 0] },
      { id: 'S2', start: [120, 0], end: [120, 80] },
      { id: 'S3', start: [120, 80], end: [200, 80] },
      { id: 'S4', start: [200, 80], end: [200, 0] },
      { id: 'S5', start: [200, 0], end: [320, 0] },
    ],
  }, { E: 28300000, od: 10.75, alpha: 6.7e-6, deltaT: 200, Sa: 20000 });
  assert.ok(loopNoThickness.warnings.some((w) => w.includes('Wall thickness t was not provided')));

  // 3. Sloped diagonal Offset vs 6-leg monotonic Multi-Leg
  const offsetRes = solveSimplified2D({
    segments: [
      { id: 'S1', start: [0, 0], end: [120, 0] },
      { id: 'S2', start: [120, 0], end: [180, 60] },
      { id: 'S3', start: [180, 60], end: [300, 60] },
    ],
  }, params);
  assert.equal(offsetRes.methodId, 'SIMPLIFIED_2D_OFFSET');
  assert.ok(offsetRes.results.stats.maxDiagStress > 0);

  const multiRes = solveSimplified2D({
    segments: [
      { id: 'S1', start: [0, 0], end: [100, 0] },
      { id: 'S2', start: [100, 0], end: [100, 60] },
      { id: 'S3', start: [100, 60], end: [220, 60] },
      { id: 'S4', start: [220, 60], end: [220, 120] },
      { id: 'S5', start: [220, 120], end: [340, 120] },
    ],
  }, params);
  assert.equal(multiRes.methodId, 'SIMPLIFIED_2D_MULTI_LEG');
  assert.equal(multiRes.results.stats.stressesAbsorbingU.length, 2);

  // 4. Unit conversion invariance across in, ft, and mm for L-shape
  const lIn = solveSimplified2D({
    unit: 'in',
    segments: [{ id: 'S1', start: [0, 0], end: [240, 0] }, { id: 'S2', start: [240, 0], end: [240, 120] }],
  }, params);
  const lFt = solveSimplified2D({
    unit: 'ft',
    segments: [{ id: 'S1', start: [0, 0], end: [20, 0] }, { id: 'S2', start: [20, 0], end: [20, 10] }],
  }, params);
  const lMm = solveSimplified2D({
    unit: 'mm',
    segments: [{ id: 'S1', start: [0, 0], end: [6096, 0] }, { id: 'S2', start: [6096, 0], end: [6096, 3048] }],
  }, params);
  assert.ok(Math.abs(lIn.results.stats.Scalc - lFt.results.stats.Scalc) < 1e-6);
  assert.ok(Math.abs(lIn.results.stats.Scalc - lMm.results.stats.Scalc) < 1e-4);
});

test('Phase 2: SPL2 benchmark fixtures replay cleanly with valid solver contracts, registered methods, and formula traces', () => {
  for (const file of ['case-001-l-bend.json', 'case-002-z-bend.json', 'case-003-loop.json']) {
    const fixture = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'src/fixtures/spl2-benchmarks', file), 'utf8'));
    const res = solveSimplified2D(fixture.input, fixture.input.params);
    assert.equal(validateSolverResultContract(res).ok, true, `${file} failed solverResultContract validation`);
    assert.equal(lookupMethod(res.methodId).ok, true, `${res.methodId} missing from METHOD_REGISTRY`);
    assert.equal(res.methodId, fixture.expected.methodId);
    assert.equal(res.status, fixture.expected.resultStatus);
    assert.ok(res.formulaIds.length >= 2);
    assert.ok(res.formulaTrace.length >= 2);
    for (const id of res.formulaIds) {
      assert.ok(getFormula(id), `formulaId ${id} missing from FORMULA_TRACE`);
    }
    const relErr = Math.abs(res.results.stats.Scalc - fixture.expected.Scalc_psi) / fixture.expected.Scalc_psi;
    assert.ok(relErr * 100 <= fixture.expected.tolerancePct, `${file} stress mismatch: ${res.results.stats.Scalc} vs ${fixture.expected.Scalc_psi}`);
  }
});

test('Phase 2 Self-Check Repairs: collinear diagonals, signed offset projection, narrow/3-leg U-loop guards, registry/status completeness, and adapter units', () => {
  const params = { E: 28300000, od: 10.75, t: 0.365, alpha: 6.7e-6, deltaT: 200, Sa: 20000 };

  // 1. Collinear 45-deg diagonal run must classify STRAIGHT_RUN and fail closed (not OFFSET PASS)
  const collinearDiagInput = {
    segments: [
      { id: 'D1', start: [0, 0], end: [100, 100] },
      { id: 'D2', start: [100, 100], end: [200, 200] },
    ],
  };
  const collinearDiagRes = solveSimplified2D(collinearDiagInput, params);
  assert.equal(collinearDiagRes.results.classification.geometryType, 'STRAIGHT_RUN');
  assert.equal(collinearDiagRes.status, 'NOT_QUALIFIED');
  assert.equal(solveOffset({ ...collinearDiagInput, params }).status, 'NOT_QUALIFIED');

  // 2. Folded diagonal offset with opposing X leg preserves signed cross-product (non-zero perpendicular stress)
  const foldedOffset = solveSimplified2D({
    segments: [
      { id: 'S1', start: [0, 0], end: [200, 0] },
      { id: 'S2', start: [200, 0], end: [100, 100] },
    ],
  }, params);
  assert.equal(foldedOffset.methodId, 'SIMPLIFIED_2D_OFFSET');
  const diagLen = Math.hypot(100, 100);
  const expectedStress = (3 * params.E * params.od * (diagLen * params.alpha * params.deltaT)) / (diagLen * diagLen);
  assert.ok(Math.abs(foldedOffset.results.stats.maxDiagStress - expectedStress) < 1e-6);

  // 3. Narrow U-loop (W <= 2R) and 3-leg U-arch fall back safely to multi-leg screening
  const narrowLoop = solveSimplified2D({
    segments: [
      { id: 'S1', start: [0, 0], end: [120, 0] },
      { id: 'S2', start: [120, 0], end: [120, 96] },
      { id: 'S3', start: [120, 96], end: [144, 96] }, // W = 24 in = 2.0 ft <= 2*R = 2.6875 ft
      { id: 'S4', start: [144, 96], end: [144, 0] },
      { id: 'S5', start: [144, 0], end: [264, 0] },
    ],
  }, params);
  assert.ok(narrowLoop.warnings.some((w) => w.includes('W > 2R')));
  const threeLegArch = solveSimplified2D({
    segments: [
      { id: 'S1', start: [0, 0], end: [0, 120] },
      { id: 'S2', start: [0, 120], end: [120, 120] },
      { id: 'S3', start: [120, 120], end: [120, 0] },
    ],
  }, params);
  assert.ok(threeLegArch.warnings.some((w) => w.includes('multi-leg guided-cantilever fallback')));

  // 4. All fail-closed outcomes use registered methodIds, STATUS_RANK-recognized NOT_QUALIFIED, and deduplicated diagnostics
  for (const [input, p] of [
    [{ segments: [] }, params],
    [{ segments: [{ id: 'S1', start: [0, 0], end: [0, 100] }] }, params],
    [collinearDiagInput, params],
    [{ segments: [{ id: 'S1', start: [0, 0, 0], end: [10, 0, 0] }, { id: 'S2', start: [10, 0, 0], end: [10, 10, 0] }, { id: 'S3', start: [10, 10, 0], end: [10, 10, 10] }] }, params],
    [{ unit: 'yards', segments: [{ id: 'S1', start: [0, 0], end: [10, 0] }, { id: 'S2', start: [10, 0], end: [10, 10] }] }, params],
    [{ segments: [{ id: 'S1', start: [0, 0], end: [100, 0] }, { id: 'S2', start: [100, 0], end: [100, 100] }] }, { ...params, deltaT: 0 }],
  ]) {
    const res = solveSimplified2D(input, p);
    assert.equal(res.status, 'NOT_QUALIFIED');
    assert.equal(Object.hasOwn(STATUS_RANK, res.status), true);
    assert.equal(lookupMethod(res.methodId).ok, true, `unregistered methodId ${res.methodId}`);
    const diagKeys = res.diagnostics.map((d) => `${d.code}:${d.message}`);
    assert.equal(new Set(diagKeys).size, diagKeys.length, 'duplicate diagnostic emitted');
  }

  // 5. canonicalToSimplified2D preserves mm unit into classification and root payload
  const simplifiedPayload = canonicalToSimplified2D({
    schemaVersion: 'canonical-geometry-v1',
    source: 'sketcher',
    unit: 'mm',
    nodes: [
      { id: 'A', x: 0, y: 0, z: 0, restraint: 'ANCHOR' },
      { id: 'B', x: 6000, y: 0, z: 0, restraint: 'FREE' },
      { id: 'C', x: 6000, y: 3000, z: 0, restraint: 'ANCHOR' },
    ],
    segments: [
      { id: 'S1', startNodeId: 'A', endNodeId: 'B', type: 'PIPE' },
      { id: 'S2', startNodeId: 'B', endNodeId: 'C', type: 'PIPE' },
    ],
  }, { plane: 'XY' });
  assert.equal(simplifiedPayload.unit, 'mm');
  assert.equal(simplifiedPayload.classification.unit, 'mm');
});

test('Phase 3 Gap 10: GC3D applies corrosion allowance & mill tolerance to section properties, forces, elbow SIFs, and fail-closed wall guards', () => {
  const nominal = sectionProperties(8.625, 0.322);
  const thinned = sectionProperties(8.625, 0.322, 0.0625, 12.5);
  assert.ok(Math.abs(thinned.t_eff - (0.322 * 0.875 - 0.0625)) < 1e-12);
  assert.ok(thinned.I < nominal.I);
  assert.ok(thinned.Z < nominal.Z);
  assert.ok(thinned.r2 > nominal.r2);

  const elbowPayload = {
    nodes: {
      A: { pos: [0, 0, 0], type: 'anchor' },
      B: { pos: [120, 0, 0], type: 'elbow' },
      C: { pos: [120, 96, 0], type: 'anchor' },
    },
    segments: [
      { id: 'S1', startNode: 'A', endNode: 'B', length_in: 120, od_in: 8.625, wt_in: 0.322, axis: 'X', compType: 'ELBOW' },
      { id: 'S2', startNode: 'B', endNode: 'C', length_in: 96, od_in: 8.625, wt_in: 0.322, axis: 'Y', compType: 'ELBOW' },
    ],
    fittingData: {
      S1: getSIFData('ELBOW', 8.625, 0.322, true, 'LR'),
      S2: getSIFData('ELBOW', 8.625, 0.322, true, 'LR'),
    },
    params: { deltaT_F: 200, E_psi: 27900000, alpha_in_in_F: 6.72e-6, Sc_psi: 20000, Sh_psi: 20000, f: 1.0 },
    includeSIF: true,
  };

  const baseRes = solveGC3D(elbowPayload);
  const corrodedRes = solveGC3D({
    ...elbowPayload,
    params: { ...elbowPayload.params, corrosionAllowance_in: 0.0625, millTolerance_pct: 12.5 },
  });

  // Corroded wall lowers moment of inertia (lower reaction F) while increasing elbow flexibility k & SIF i_i
  assert.ok(corrodedRes.results.legResults[1].F_lbf < baseRes.results.legResults[1].F_lbf);
  assert.ok(corrodedRes.results.legResults[1].i_i > baseRes.results.legResults[1].i_i);
  assert.ok(corrodedRes.results.legResults[1].k > baseRes.results.legResults[1].k);
  // On a long-leg elbow (L >> 3*k*R_e), thinner-wall SIF increase outweighs k growth -> higher intensified SE
  const longElbowPayload = {
    ...elbowPayload,
    nodes: {
      A: { pos: [0, 0, 0], type: 'anchor' },
      B: { pos: [360, 0, 0], type: 'elbow' },
      C: { pos: [360, 600, 0], type: 'anchor' },
    },
    segments: [
      { id: 'S1', startNode: 'A', endNode: 'B', length_in: 360, od_in: 8.625, wt_in: 0.322, axis: 'X', compType: 'ELBOW' },
      { id: 'S2', startNode: 'B', endNode: 'C', length_in: 600, od_in: 8.625, wt_in: 0.322, axis: 'Y', compType: 'ELBOW' },
    ],
  };
  const baseLongRes = solveGC3D(longElbowPayload);
  const corrLongRes = solveGC3D({
    ...longElbowPayload,
    params: { ...longElbowPayload.params, corrosionAllowance_in: 0.0625, millTolerance_pct: 12.5 },
  });
  assert.ok(
    corrLongRes.results.nodeResults.find((n) => n.nodeId === 'B').SE_psi >
      baseLongRes.results.nodeResults.find((n) => n.nodeId === 'B').SE_psi
  );
  assert.ok(corrodedRes.formulas.some((f) => f.name.includes('Effective pipe wall thickness')));

  // Invalid allowances or exhausted wall fail closed
  const negAllowance = solveGC3D({ ...elbowPayload, params: { ...elbowPayload.params, corrosionAllowance_in: -0.05 } });
  assert.equal(negAllowance.status, 'NOT_QUALIFIED');
  assert.ok(negAllowance.diagnostics.some((d) => d.code === 'GC3D_WALL_ADJUSTMENTS_INVALID'));

  const exhaustedWall = solveGC3D({ ...elbowPayload, params: { ...elbowPayload.params, corrosionAllowance_in: 0.322 } });
  assert.equal(exhaustedWall.status, 'NOT_QUALIFIED');
  assert.ok(exhaustedWall.diagnostics.some((d) => d.code === 'GC3D_EFFECTIVE_WALL_INVALID'));
});

test('Phase 3 Gaps 2 & 9: solveBranchScreening computes Tee/Olet SIF, BRLEN deduction, and integrates with AnalysisStore via solveByTopologyRouterSync', () => {
  resetAllStores();
  const baseParams = { deltaT_F: 200, E_psi: 27900000, alpha_in_in_F: 6.72e-6, Sc_psi: 20000, Sh_psi: 20000, f: 1.0 };

  const teePayload = {
    nodes: {
      W: { pos: [0, 0, 0], type: 'anchor' },
      T: { pos: [120, 0, 0], type: 'tee' },
      E: { pos: [240, 0, 0], type: 'anchor' },
      N: { pos: [120, 96, 0], type: 'anchor' },
    },
    segments: [
      { id: 'WEST', startNode: 'W', endNode: 'T', length_in: 120, od_in: 8.625, wt_in: 0.322, dn_mm: 200, schedule: '40', axis: 'X', compType: 'TEE' },
      { id: 'EAST', startNode: 'T', endNode: 'E', length_in: 120, od_in: 8.625, wt_in: 0.322, dn_mm: 200, schedule: '40', axis: 'X', compType: 'TEE' },
      { id: 'BRANCH', startNode: 'T', endNode: 'N', length_in: 96, od_in: 4.5, wt_in: 0.237, dn_mm: 100, schedule: '40', axis: 'Y', compType: 'TEE' },
    ],
    fittingData: {},
  };

  // 1. Direct solveGC3D still blocks branch runs (GC3D-BRANCH-001 preserved)
  assert.equal(solveGC3D({ ...teePayload, params: baseParams }).status, 'UNSUPPORTED_GEOMETRY');

  // 2. V12 Mode 1 without params stays BRANCH_TOPOLOGY_SCREENING_V1 gate-only
  const v12GateOnly = solveBranchScreening({ ...teePayload, fittingData: {} });
  assert.equal(v12GateOnly.methodId, 'BRANCH_TOPOLOGY_SCREENING_V1');
  assert.equal(v12GateOnly.status, 'BRANCH_SCREENING_ONLY');

  // 3. Mode 2 with params applies Tee C2E deduction (CMP-TEE-REDUCING-NPS8X4-SCH40-SCREEN: branchC2E_in = 6) + unreinforcedTeeSIF
  const resWithParams = solveByTopologyRouterSync({ ...teePayload, params: baseParams });
  assert.equal(resWithParams.routing.selectedSolver, 'BRANCH_SCREENING');
  assert.equal(lookupMethod(resWithParams.methodId).ok, true);
  for (const id of resWithParams.formulaIds) {
    assert.ok(getFormula(id), `formulaId ${id} missing from FORMULA_TRACE`);
  }
  const branchLeg = resWithParams.results.legResults.find((l) => l.legId === 'BRANCH');
  assert.equal(branchLeg.L_in, 96);
  assert.equal(branchLeg.L_eff_in, 90);
  const expectedHeaderProps = sectionProperties(8.625, 0.322);
  const expectedTeeSif = unreinforcedTeeSIF(expectedHeaderProps.t_eff, expectedHeaderProps.r2);
  assert.ok(Math.abs(branchLeg.i_i - expectedTeeSif.i_i) < 1e-12);
  assert.ok(branchLeg.i_i > 1.0);
  assert.equal(resWithParams.results.overallResult, resWithParams.status);

  // 4. Stub branch shorter than BRLEN fails closed
  const stubFail = solveBranchScreening({
    ...teePayload,
    segments: [
      teePayload.segments[0],
      teePayload.segments[1],
      { ...teePayload.segments[2], length_in: 5 },
    ],
    params: baseParams,
  });
  assert.equal(stubFail.status, 'NOT_QUALIFIED');
  assert.ok(stubFail.diagnostics.some((d) => d.code === 'BRANCH_EFFECTIVE_LENGTH_INVALID'));

  // 5. Missing BRLEN with thermal params computes conservatively and caps verdict (not PASSED)
  const missingBrlenWithParams = solveBranchScreening({
    nodes: teePayload.nodes,
    segments: [
      { ...teePayload.segments[0], dn_mm: 50 },
      { ...teePayload.segments[1], dn_mm: 50 },
      { ...teePayload.segments[2], dn_mm: 25 },
    ],
    params: baseParams,
  });
  assert.ok(missingBrlenWithParams.diagnostics.some((d) => d.code === 'BRLEN_REQUIRED'));
  assert.ok(missingBrlenWithParams.results.legResults.length === 3);
  assert.notEqual(missingBrlenWithParams.status, 'PASSED');

  // 6. AnalysisStore Sketcher import on Tee routes through topology router & updates SIF when corrosion allowance changes
  const mmPerIn = 25.4;
  useAnalysisStore.getState().importFromSketcher(
    {
      W: { pos: [0, 0, 0], type: 'anchor' },
      T: { pos: [120 * mmPerIn, 0, 0], type: 'tee' },
      E: { pos: [240 * mmPerIn, 0, 0], type: 'anchor' },
      N: { pos: [120 * mmPerIn, 96 * mmPerIn, 0], type: 'anchor' },
    },
    [
      { id: 'WEST', startNode: 'W', endNode: 'T', properties: { dn: 200, schedule: '40', type: 'PIPE' } },
      { id: 'EAST', startNode: 'T', endNode: 'E', properties: { dn: 200, schedule: '40', type: 'PIPE' } },
      { id: 'BRANCH', startNode: 'T', endNode: 'N', properties: { dn: 100, schedule: '40', type: 'PIPE' } },
    ],
    { designTemperature: 270 }
  );

  const storeState = useAnalysisStore.getState();
  assert.equal(storeState.activeSolver, 'BRANCH_SCREENING');
  assert.equal(storeState.legResults.length, 3);
  assert.ok(storeState.nodeResults.some((n) => n.isBranchJunction && n.nodeId === 'T'));
  const teeStressBefore = storeState.nodeResults.find((n) => n.nodeId === 'T').SE_psi;

  useAnalysisStore.getState().setParams({ corrosionAllowance_in: 0.0625 });
  const teeStressAfter = useAnalysisStore.getState().nodeResults.find((n) => n.nodeId === 'T').SE_psi;
  assert.ok(teeStressAfter > teeStressBefore);
});
