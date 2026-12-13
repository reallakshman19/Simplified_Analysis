// Step 5 of docs/PLAN_MERGE_3D_SOLVER_INTO_3D_CALC.md: 3D Calc project files, old Pipe Solver
// 3D Solver projects opening in 3D Calc, and the 3D Solver fixtures in the 3D Calc mock bar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCalc3DProject, parseCalc3DProject, pipeSolver3DToCalc3D, CALC3D_PROJECT_SCHEMA_VERSION } from '../src/3d-analysis/project/calc3DProject.js';
import { PIPE_SOLVER_MOCKS } from '../src/calc-extended/mocks/pipeSolverMocks.js';
import { runExtendedSolver } from '../src/calc-extended/solver/ExtendedSolver.js';
import { runLumpedMethodFor3DCalc } from '../src/core/solvers/gc3d/calcMethods.js';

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
    expansionRule: 'TOTAL_RUN', verticalAxis: 'Z', supportLoadMethod: 'FRAME', includeSIF: false,
  });
  assert.deepEqual(project.weightDefaults, state.weightDefaults);
});

test('files 3D Calc cannot use are refused with a plain message', () => {
  assert.throws(() => parseCalc3DProject('{not json'), /not valid JSON/);
  assert.throws(() => parseCalc3DProject({ schemaVersion: 'other' }), /Unknown project file/);
  assert.throws(() => parseCalc3DProject({ schemaVersion: 'pipe-solver-project-v1', projectVariant: 'manual-2d' }), /only 3D Solver projects/);
  const bad = buildCalc3DProject(state);
  assert.throws(() => parseCalc3DProject({ ...bad, model: { ...bad.model, segments: [{ id: 'S9', startNode: 'A', endNode: 'Q' }] } }), /S9/);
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
