// Step 5 of docs/PLAN_MERGE_3D_SOLVER_INTO_3D_CALC.md: 3D Calc project files, old Pipe Solver
// 3D Solver projects opening in 3D Calc, and the 3D Solver fixtures in the 3D Calc mock bar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCalc3DProject, parseCalc3DProject, pipeSolver3DToCalc3D, CALC3D_PROJECT_SCHEMA_VERSION } from '../src/3d-analysis/project/calc3DProject.js';
import { PIPE_SOLVER_MOCKS } from '../src/calc-extended/mocks/pipeSolverMocks.js';
import { runExtendedSolver } from '../src/calc-extended/solver/ExtendedSolver.js';
import { runLumpedMethodFor3DCalc } from '../src/core/solvers/gc3d/calcMethods.js';
import { create3DSimplifiedReport, create3DSimplifiedReportMarkdown } from '../src/3d-analysis/reporting/create3DSimplifiedReport.js';
import { buildPipeSolverProjectSnapshot, parseAndValidatePipeSolverProject } from '../src/calc-extended/project/pipeSolverProjectCodec.js';
import { useExtendedStore } from '../src/calc-extended/store/useExtendedStore.js';
import { usePipeRackStore } from '../src/piperack/store/usePipeRackStore.js';
import { compareBM05, loadBM05 } from '../src/benchmarking/samples/bm05.js';
import { canonicalGeometryToSketcher, sketcherToCanonicalGeometry } from '../src/core/geometry/adapters/sketcherToCanonicalGeometry.js';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { useAppStore } from '../src/store/appStore.js';
import { lastBackgroundRun } from '../src/3d-analysis/store/runAnalysis.js';
import { primaryRunState } from '../src/3d-analysis/professional/runStatus.js';

const state = {
  nodes: {
    A: { pos: [0, 0, 0], type: 'anchor', imposedMovement_in: { x: 0.25, y: 0, z: 0 }, nozzle: { vesselOD_in: 96, vesselThk_in: 0.75, allowables: { M_C: 50000 } } },
    B: { pos: [6096, 0, 0], type: 'elbow' },
    C: { pos: [6096, 3048, 0], type: 'anchor' },
  },
  segments: [{ id: 'S1', startNode: 'A', endNode: 'B', od_in: 6.625 }, { id: 'S2', startNode: 'B', endNode: 'C', od_in: 6.625 }],
  fittingData: { S1: { k: 1, i_i: 1, R_e: 0 } },
  params: { designTemp_F: 450, installTemp_F: 70, Sa_psi: 30000 },
  calcMethod: 'LUMPED_2D_BUNDLE', forceConvention: '3EI', ignoreShortDrops: true, frictionFactor: 0.4,
  expansionRule: 'TOTAL_RUN', verticalAxis: 'Z', supportLoadMethod: 'FRAME', includeSIF: false,
  weightDefaults: { fluidDensity_kg_m3: 1000 },
  legResults: [{ legId: 'S1' }], selectedNodeId: 'A',
};

test('a 3D Calc project keeps the model, anchor movement, nozzle data and settings', () => {
  const file = JSON.parse(JSON.stringify(buildCalc3DProject(state)));
  assert.equal(file.schemaVersion, CALC3D_PROJECT_SCHEMA_VERSION);
  assert.equal(file.legResults, undefined, 'results are not saved');
  const project = parseCalc3DProject(JSON.stringify(file));
  assert.equal(project.kind, 'calc3d');
  assert.deepEqual(project.model.nodes, state.nodes);
  assert.deepEqual(project.model.segments, state.segments);
  assert.deepEqual(project.model.fittingData, state.fittingData);
  assert.deepEqual(project.params, state.params);
  assert.deepEqual(project.settings, {
    calcMethod: 'LUMPED_2D_BUNDLE', forceConvention: '3EI', ignoreShortDrops: true, frictionFactor: 0.4,
    expansionRule: 'TOTAL_RUN', verticalAxis: 'Z', supportLoadMethod: 'FRAME', includeSIF: false, nozzleLoadBasis: 'FRAME_PCD',
  });
  assert.deepEqual(project.weightDefaults, state.weightDefaults);
});

test('3D Calc projects save equipment connections, cases and screening inputs together', () => {
  const equipmentConfig = { connections: [
    {
      id: 'Pump A', loadSource: 'NODE_REACTION', nodeId: 'A', pointMm: [100, 0, 50],
      orientation: { radial: [1, 0, 0], longitudinal: [0, 0, 1] },
      allowableSource: 'Vendor datasheet A', allowables: { F_r: { positive: 1200, negative: 1000 }, M_c: 5000 },
      interactionMethod: 'max', shell: { radiusMm: 1000, wallMm: 20, nozzleRadiusMm: 75, designStressMPa: 140 },
      flange: { ratingPsi: 200, gasketDiameterMm: 100, designPressureMPa: 0.5 },
      combinations: [
        { id: 'Operating', terms: [{ frameCase: 'OPE', factor: 1 }] },
        { id: 'Expansion range', mode: 'STATE_RANGE', terms: [{ frameCase: 'OPE', factor: 1 }, { frameCase: 'SUS', factor: -1 }] },
      ],
    },
    {
      id: 'Pump B', loadSource: 'MEMBER_END', memberId: 'S2', end: 'END',
      combinations: [{ id: 'Upset', terms: [{ frameCase: 'OCC', factor: -0.5 }, {
        factor: 1, wrench: { pointMm: [6096, 3048, 0], forceN: [10, -20, 30], momentNmm: [-40, 50, 60] },
      }] }],
    },
  ] };
  const saved = buildCalc3DProject({ ...state, equipmentConfig, equipmentLoads: { revision: 9, status: 'CALCULATED' } });
  assert.equal(saved.equipmentLoads, undefined);
  assert.deepEqual(saved.equipmentConfig, equipmentConfig);
  assert.deepEqual(parseCalc3DProject(JSON.stringify(saved)).equipmentConfig, equipmentConfig);
  delete saved.equipmentConfig;
  assert.deepEqual(parseCalc3DProject(saved).equipmentConfig, { connections: [] });
});

test('3D Calc reports preserve signed equipment loads, units and solve provenance', () => {
  const equipmentLoads = {
    status: 'PARTIAL', basis: 'Beam-element FEA (PCD)', pcdCommit: '8b12499de87a6b62fbf41d1839d633586e373e74', revision: 23,
    caseDiagnostics: [{ id: 'OPE', status: 'CALCULATED', available: true, contactConverged: true, residual_N: 0.001 }],
    warnings: ['Check directional allowables.'],
    connections: {
      'Pump | A': { id: 'Pump | A', loadSource: 'MEMBER_END', memberId: 'S2', end: 'END', sourcePointMm: [0, 0, 0], records: {
        Operating: {
          id: 'Operating', status: 'PARTIAL', combinationMode: 'SIGNED_COMBINATION', terms: [{ frameCase: 'OPE', factor: 1 }],
          wrench: { pointMm: [100, 0, 50], forceN: [1.25, -2, 3], momentNmm: [-4, 5.5, -6.125] },
          local: { axes: [[1, 0, 0], [0, 0, 1], [0, -1, 0]], forceN: [1.25, 3, 2], momentNmm: [-4, -6.125, -5.5] },
          checks: { vendor: { status: 'PARTIAL' } }, incomplete: ['vendor'],
        },
      } },
    },
  };
  const report = create3DSimplifiedReport({ equipmentLoads });
  const table = JSON.parse(JSON.stringify(report)).equipmentTable;
  assert.equal(table.basis, equipmentLoads.basis);
  assert.equal(table.pcdCommit, equipmentLoads.pcdCommit);
  assert.equal(table.revision, 23);
  assert.deepEqual(table.units, { length: 'mm', force: 'N', moment: 'N·mm' });
  assert.deepEqual(table.caseDiagnostics, equipmentLoads.caseDiagnostics);
  const [row] = table.rows;
  assert.deepEqual(row.source, { loadSource: 'MEMBER_END', nodeId: null, memberId: 'S2', memberEnd: 'END', pointMm: [0, 0, 0] });
  assert.deepEqual(row.terms, [{ frameCase: 'OPE', factor: 1 }]);
  assert.deepEqual(row.pointMm, [100, 0, 50]);
  assert.deepEqual(row.global, { forceN: [1.25, -2, 3], momentNmm: [-4, 5.5, -6.125] });
  assert.deepEqual(row.local, equipmentLoads.connections['Pump | A'].records.Operating.local);
  const markdown = create3DSimplifiedReportMarkdown(report);
  assert.ok(markdown.includes('Pump \\| A | Operating | PARTIAL | Member S2 END | 1 × OPE'));
  assert.ok(markdown.includes('Operating | 1.25 | -2 | 3 | -4 | 5.5 | -6.125 |'));
  assert.ok(markdown.includes('Operating | 1.25 | 3 | 2 | -4 | -6.125 | -5.5 |'));
  assert.match(markdown, /Check directional allowables/u);
  assert.equal(create3DSimplifiedReport({ equipmentLoads: { pending: true } }).equipmentTable, undefined);
});

test('files 3D Calc cannot use are refused with a plain message', () => {
  assert.throws(() => parseCalc3DProject('{not json'), /not valid JSON/);
  assert.throws(() => parseCalc3DProject({ schemaVersion: 'other' }), /Unknown project file/);
  assert.throws(() => parseCalc3DProject({ schemaVersion: 'pipe-solver-project-v1', projectVariant: 'manual-2d' }), /Open it in its corresponding Pipe Solver workspace/);
  const bad = buildCalc3DProject(state);
  assert.throws(() => parseCalc3DProject({ ...bad, model: { ...bad.model, segments: [{ id: 'S9', startNode: 'A', endNode: 'Q' }] } }), /S9/);
});

test('legacy 3D Calc method omissions do not adopt the current workspace defaults', () => {
  const old = { ...buildCalc3DProject(state), settings: { verticalAxis: 'Y' } };
  assert.deepEqual(parseCalc3DProject(old).settings, {
    calcMethod: 'PER_LEG', supportLoadMethod: 'THREE_MOMENT', nozzleLoadBasis: 'FRAME_PCD', verticalAxis: 'Y',
  });
  const current = buildCalc3DProject({ ...state, calcMethod: 'CODE_PCD', supportLoadMethod: 'LOAD_CASES_PCD', nozzleLoadBasis: 'LOAD_CASES_PCD' });
  const result = parseCalc3DProject(current);
  assert.deepEqual(result.settings, current.settings);
});

function equipmentProjectFile(variant) {
  const { geometry, project } = loadBM05();
  const sketch = canonicalGeometryToSketcher(geometry);
  const snapshot = buildPipeSolverProjectSnapshot({
    extendedState: { ...useExtendedStore.getState(), activeSubTab: variant, engineeringProject: {
      geometry: sketcherToCanonicalGeometry(sketch.nodes, sketch.segments),
      equipment: project, frameSettings: project.frameSettings, primaryCase: 'OPERATING', includeRack: variant === 'spatial-frame',
    } },
    pipeRackState: usePipeRackStore.getState(),
  });
  return JSON.parse(JSON.stringify(snapshot));
}

for (const variant of ['equipment', 'spatial-frame']) {
  test(`saved Pipe Solver ${variant} previews the network and archives the exact legacy calculation inputs`, () => {
    const original = equipmentProjectFile(variant);
    assert.equal(parseAndValidatePipeSolverProject(original).projectVariant, variant);
    const preview = parseCalc3DProject(JSON.stringify(original));
    assert.equal(preview.kind, 'legacy-pipe-solver-preview');
    assert.deepEqual(preview.geometry, original.extended.engineeringProject.geometry);
    assert.deepEqual(preview.equipmentConfig, { connections: [] });
    assert.equal(preview.compatibility.mode, 'preview');
    assert.equal(preview.compatibility.basis, 'Pipe Solver Spatial Frame');
    assert.equal(preview.compatibility.projectVariant, variant);
    assert.deepEqual(preview.compatibility.project, original);
    assert.match(preview.notes.join(' '), /original project retains its frame settings, named cases, equipment connections, and rack inputs/u);

    const saved = buildCalc3DProject({ ...state, compatibility: preview.compatibility });
    const reopened = parseCalc3DProject(JSON.stringify(saved));
    assert.equal(reopened.kind, 'legacy-pipe-solver-preview');
    assert.deepEqual(reopened.geometry, preview.geometry);
    assert.deepEqual(reopened.compatibility.project, original);
    if (variant === 'equipment') {
      const legacy = parseAndValidatePipeSolverProject(reopened.compatibility.project).extended.engineeringProject;
      const benchmark = compareBM05(legacy.geometry, legacy.equipment);
      assert.equal(benchmark.passed, 396);
      assert.equal(benchmark.total, 396);
    }
  });
}

test('an explicitly converted Beam-element FEA model reopens separately from its archived Pipe Solver project', () => {
  const original = equipmentProjectFile('equipment');
  const preview = parseCalc3DProject(original);
  const compatibility = { ...preview.compatibility, mode: 'converted' };
  const equipmentConfig = { connections: [{
    id: 'Current connection', loadSource: 'NODE_REACTION', nodeId: 'A',
    combinations: [{ id: 'OPE', terms: [{ frameCase: 'OPE', factor: 1 }] }],
  }] };
  const saved = buildCalc3DProject({ ...state, compatibility, equipmentConfig, supportLoadMethod: 'LOAD_CASES_PCD' });
  const reopened = parseCalc3DProject(JSON.stringify(saved));
  assert.equal(reopened.kind, 'calc3d');
  assert.equal(reopened.settings.supportLoadMethod, 'LOAD_CASES_PCD');
  assert.deepEqual(reopened.model.nodes, state.nodes);
  assert.deepEqual(reopened.equipmentConfig, equipmentConfig);
  assert.deepEqual(reopened.compatibility.project, original);
});

test('a malformed geometry or archive cannot be opened as a compatibility preview', () => {
  const original = equipmentProjectFile('equipment');
  const wrongWorkspace = { ...original, activeSubTab: '2d' };
  assert.throws(() => parseCalc3DProject(wrongWorkspace), /variant does not match/);
  const geometry = original.extended.engineeringProject.geometry;
  geometry.segments[0].endNodeId = 'missing node';
  assert.throws(() => parseCalc3DProject(original), /geometry cannot be previewed/);
  const saved = buildCalc3DProject(state);
  assert.throws(() => parseCalc3DProject({ ...saved, compatibility: { mode: 'preview' } }), /must contain an original Pipe Solver/);
  assert.throws(() => parseCalc3DProject({ ...saved, compatibility: { mode: 'other', project: original } }), /Unknown Pipe Solver compatibility mode/);
});

test('store keeps the legacy preview locked until conversion and can reopen either saved mode', async (t) => {
  const store = useAnalysisStore.getState;
  const before = store();
  const appBefore = useAppStore.getState();
  t.after(() => {
    useAnalysisStore.setState(before);
    useAppStore.setState(appBefore);
  });
  const original = equipmentProjectFile('equipment');
  const open = (file) => store().loadCalc3DProject(parseCalc3DProject(file));
  const save = () => JSON.stringify(buildCalc3DProject(store()));

  assert.equal(open(buildCalc3DProject(state)), true);
  assert.ok(store().viewSupportLoads);
  assert.equal(open(original), true);
  assert.ok(store().nodes.N00);
  assert.deepEqual(primaryRunState(store()), { text: 'Legacy geometry preview', current: false });
  assert.equal(store().viewSupportLoads, null);
  assert.equal(store().equipmentLoads, null);
  assert.equal(useAppStore.getState().resultsStale, true);
  const lockedRevision = store().analysisRevision;
  store().useBeamElementFEA();
  await store().runModes();
  assert.equal(store().analysisRevision, lockedRevision);
  assert.equal(store().modesResult, null);
  store().runAnalysis();
  assert.equal(store().viewRun, null);

  assert.equal(open(save()), true);
  assert.equal(store().compatibility.mode, 'preview');
  assert.deepEqual(store().compatibility.project, original);
  store().convertLegacyGeometry();
  await lastBackgroundRun();
  assert.equal(store().compatibility.mode, 'converted');
  assert.equal(store().calcMethod, 'CODE_PCD');
  assert.equal(store().supportLoadMethod, 'LOAD_CASES_PCD');
  assert.ok(store().viewSupportLoads?.loadCases);
  assert.deepEqual(store().equipmentConfig, { connections: [] });
  assert.deepEqual(store().compatibility.project, original);
  const equipmentConfig = { connections: [{
    id: 'New operating connection', nodeId: 'N00', loadSource: 'NODE_REACTION',
    combinations: [{ id: 'Operating', terms: [{ frameCase: 'OPE', factor: 1 }] }],
  }] };
  store().setEquipmentConfig(equipmentConfig);
  await lastBackgroundRun();
  assert.equal(open(save()), true);
  await lastBackgroundRun();
  assert.equal(store().compatibility.mode, 'converted');
  assert.equal(primaryRunState(store()).current, true);
  assert.deepEqual(store().equipmentConfig, equipmentConfig);
  const reopenedOriginal = parseAndValidatePipeSolverProject(store().compatibility.project);
  assert.deepEqual(reopenedOriginal.extended.engineeringProject.equipment, original.extended.engineeringProject.equipment);
});

test('a method this version does not have opens on the default, with a note (S1)', () => {
  const saved = buildCalc3DProject(state);
  const opened = parseCalc3DProject({ ...saved, settings: { ...saved.settings, calcMethod: 'NOPE', supportLoadMethod: 'PCD_FRAME_V9' } });
  assert.equal(opened.settings.calcMethod, 'PER_LEG');
  assert.equal(opened.settings.supportLoadMethod, 'THREE_MOMENT');
  assert.equal(opened.notes.length, 2);
  assert.match(opened.notes[0], /calculation method "NOPE".*opened on Per leg \(GC3D\)/);
  assert.match(opened.notes[1], /support-load method "PCD_FRAME_V9".*opened on Three-moment/);
  const known = parseCalc3DProject({ ...saved, settings: { ...saved.settings, calcMethod: 'LUMPED_2D_BUNDLE', supportLoadMethod: 'FRAME' } });
  assert.deepEqual([known.settings.calcMethod, known.settings.supportLoadMethod, known.notes], ['LUMPED_2D_BUNDLE', 'FRAME', []]);
});

// A converted route in the GC3D form the lumped method reads (positions mm, nps/schedule/material).
function asModel(converted) {
  const nodes = Object.fromEntries(Object.entries(converted.sketch.nodes).map(([id, n]) => [id, { ...n, ...(converted.nodeExtras[id] || {}) }]));
  const segments = converted.sketch.segments.map((s) => ({ id: s.id, startNode: s.startNode, endNode: s.endNode, nps: s.properties.pipe.nps, schedule: s.properties.pipe.schedule, material: s.properties.material }));
  return { nodes, segments };
}
const run = (converted, fixtureInputs) => runLumpedMethodFor3DCalc(asModel(converted), {
  params: converted.params, methodId: converted.settings.calcMethod, forceConvention: converted.settings.forceConvention,
  frictionFactor: converted.settings.frictionFactor, ignoreShortDrops: converted.settings.ignoreShortDrops, shortDropLimit_ft: fixtureInputs.shortDropLimit_ft,
});

for (const fixture of PIPE_SOLVER_MOCKS['3d']) {
  for (const methodology of ['GUIDED_CANTILEVER', '2D_BUNDLE']) {
    test(`old 3D Solver project ${fixture.id} (${methodology}) opens in 3D Calc with the 3D Solver's per-axis results`, () => {
      const project = { schemaVersion: 'pipe-solver-project-v1', projectVariant: '3d', methodology, extended: fixture.inputs };
      const converted = parseCalc3DProject(JSON.stringify(project));
      assert.equal(converted.kind, 'legacy-3d');
      assert.deepEqual(converted.equipmentConfig, { connections: [] });
      assert.equal(converted.settings.forceConvention, '3EI');
      assert.equal(converted.settings.calcMethod, methodology === '2D_BUNDLE' ? 'LUMPED_2D_BUNDLE' : 'LUMPED_GUIDED_CANTILEVER');
      const direct = runExtendedSolver({ ...fixture.inputs, methodology });
      assert.deepEqual(run(converted, fixture.inputs).axes, direct.axes);
    });
  }
}

test('boundary movement of an old project becomes anchor 2 movement with the same deltas', () => {
  const fixture = PIPE_SOLVER_MOCKS['3d'][1];
  const inputs = { ...fixture.inputs, boundaryMovement: { x: 0.5, y: 0.3, z: 0.2 } };
  const converted = pipeSolver3DToCalc3D(inputs, 'GUIDED_CANTILEVER');
  assert.ok(converted.nodeExtras[inputs.anchors.anchor2].imposedMovement_in);
  const direct = runExtendedSolver({ ...inputs, methodology: 'GUIDED_CANTILEVER' });
  const mine = run(converted, inputs);
  for (const axis of ['X', 'Y', 'Z']) {
    assert.ok(Math.abs(mine.axes[axis].delta - direct.axes[axis].delta) < 1e-9, `${axis}: ${mine.axes[axis].delta} vs ${direct.axes[axis].delta}`);
  }
});

test('vessel data becomes a nozzle at anchor 1; vendor nozzle loads are its typed loads, not vendor allowables', () => {
  const fixture = PIPE_SOLVER_MOCKS['3d'].find((f) => f.inputs.vessel.vendorNozzleLoads);
  const converted = pipeSolver3DToCalc3D(fixture.inputs, 'GUIDED_CANTILEVER');
  const { nozzle } = converted.nodeExtras[fixture.inputs.anchors.anchor1];
  assert.equal(nozzle.vesselOD_in, fixture.inputs.vessel.vesselOD);
  assert.equal(nozzle.vesselThk_in, fixture.inputs.vessel.vesselThk);
  assert.equal(nozzle.nozzleOD_in, 2 * fixture.inputs.vessel.nozzleRad);
  assert.equal(nozzle.radialAxis, 'X');
  // The 3D Solver used them as loads at the nozzle (owner, S9a), so they are not limits.
  assert.deepEqual(nozzle.allowables, {});
  assert.equal(nozzle.loadsFrom, 'TYPED');
  assert.deepEqual(nozzle.typedLoads, { F_r: 1000, M_L: 2000, M_C: 3000 });
  assert.equal(nozzle.flange.loads, 'METHOD');
  assert.ok(converted.notes.some((n) => /Flange data/.test(n)));
});

test('source sketch and calculation remain distinct across save, reopen, and re-save', async ()=>{
  const { readFileSync }=await import('node:fs');
  const {prepareSourceImport}=await import('../src/core/geometry/adapters/prepareSourceImport.js');
  const {makeNativeSketch}=await import('../src/sketcher/adapters/nativeSketchFile.js');
  const {normalizeProjectFrame}=await import('../src/core/geometry/projectFrame.js');
  const {sourceOrientation}=await import('../src/core/geometry/projectFrame.js');
  const path=new URL('fixtures/uxml/lfea-bm1-drawing.uxml',import.meta.url);
  const raw=readFileSync(path,'utf8');
  const frame=normalizeProjectFrame({upAxis:'Y'});
  const source=prepareSourceImport('uxml',raw,{verticalAxis:'Y',orientation:sourceOrientation('Z','Y')});
  const document=makeNativeSketch(source,frame);
  const file=buildCalc3DProject({...state,archivedSourceSketch:{scope:'CONNECTED_SELECTION',document},sketcherOutOfDate:true});
  const read=parseCalc3DProject(JSON.stringify(file));
  assert.deepEqual(read.model.nodes,state.nodes);
  assert.equal(read.archivedSourceSketch.scope,'CONNECTED_SELECTION');
  assert.equal(read.archivedSourceSketch.document.sourceModel.rawText,raw);
  assert.equal(read.archivedSourceSketch.document.segments.length,15);
  assert.equal(read.archivedSourceSketch.document.sourceModel.records.flatMap(r=>r.restraintEvidence?.rows??[]).length,12);
  assert.equal(read.archivedSourceSketch.document.projectFrame.upAxis,'Y');
  assert.equal(read.sourceResendRequired,true);
  assert.match(read.notes.join(' '),/complete source sketch.*out of date/);
  assert.deepEqual(buildCalc3DProject({...read.model,archivedSourceSketch:read.archivedSourceSketch}).editableSource,file.editableSource);
  file.editableSource.document.segments[0].endNode='missing';
  assert.throws(()=>parseCalc3DProject(file),/Missing native segment endpoint/);
  assert.equal(parseCalc3DProject(buildCalc3DProject(state)).archivedSourceSketch,null);
});
