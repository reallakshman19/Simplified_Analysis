import test from 'node:test';
import assert from 'node:assert/strict';
import benchmark from '../benchmarks/samples/BM-05/expected-results.json' with { type: 'json' };
import { loadBM05 } from '../src/benchmarking/samples/bm05.js';
import { lookupGasketG } from '../src/calc-extended/db/gasketTable.js';
import { runPcdSolver } from '../src/core/pcd/pcdApi.js';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { loadMockModel } from '../src/3d-analysis/mockModels.js';
import { buildCalc3DProject, parseCalc3DProject } from '../src/3d-analysis/project/calc3DProject.js';
import { runTaskInline } from '../src/3d-analysis/run/tasks.js';
import { solveEquipmentFromCases } from '../src/3d-analysis/solvers/equipmentFromCases.js';
import { loadCaseInput, solvePcdLoadCases } from '../src/3d-analysis/solvers/pcdLoadCases.js';
import { lastBackgroundRun } from '../src/3d-analysis/store/runAnalysis.js';
import { useAppStore } from '../src/store/appStore.js';
import { catalogForMember, insertCatalogRigid } from '../src/3d-analysis/model/catalogRigid.js';
import { build3DSimplifiedModelContract } from '../src/3d-analysis/model/3dSimplifiedModelContract.js';
import { segmentMass } from '../src/3d-analysis/solvers/segmentMass.js';

const lengthMm = 2000;
const odMm = 168.3;
const wallMm = 7.11;
const densityKgM3 = 7850;
const boreMm = odMm - 2 * wallMm;
const weightN = Math.PI * (odMm ** 2 - boreMm ** 2) / 4 * lengthMm * 1e-9 * densityKgM3 * 9.80665;
const restraint = { x: true, y: true, z: true, rx: true, ry: true, rz: true };
const orientation = { radial: [0, 0, 1], longitudinal: [1, 0, 0] };
const allowables = { F_r: 1e7, F_l: 1e7, F_c: 1e7, M_r: 1e9, M_l: 1e9, M_c: 1e9 };
const params = { E_psi: 29.5e6, alpha_in_in_F: 6.5e-6, deltaT_F: 0 };

function support(nodeId) {
  return { id: `SUP-${nodeId}`, nodeId, type: 'anchor', restraint };
}

function segment(id, startNode, endNode) {
  return {
    id, startNode, endNode, type: 'PIPE', length_mm: lengthMm,
    pipe: { od_mm: odMm, wall_mm: wallMm, materialDensity_kg_m3: densityKgM3 },
    contents: { fluidDensity_kg_m3: 0 }, insulation: { thickness_mm: 0 },
  };
}

function fixture(branch = false) {
  const points = branch ? { A: [0, 0], B: [lengthMm, 0], C: [0, lengthMm] } : { A: [0, 0], B: [lengthMm, 0] };
  const nodes = Object.fromEntries(Object.entries(points).map(([id, [x_mm, y_mm]]) => [id, { id, point: { x_mm, y_mm, z_mm: 0 } }]));
  return {
    nodes,
    segments: [segment('MAIN', 'A', 'B'), ...(branch ? [segment('BRANCH', 'A', 'C')] : [])],
    supports: branch ? [support('A'), support('B')] : [support('A')],
  };
}

function runCases(model, options = {}) {
  const input = loadCaseInput(model, { params, elbows: 'CHORDS', ...options });
  const { geometry, cases, ranges, baseSettings } = input;
  const run = runPcdSolver(input.solverId, { geometry, cases, ranges, baseSettings });
  return { input, run };
}

const combination = (id, ...terms) => ({ id, terms });
const term = (frameCase, factor = 1) => ({ frameCase, factor });

function connection(id, source, pointMm, combinations = [combination('GRAVITY', term('SUS'))]) {
  return { id, ...source, pointMm, orientation, allowables, allowableSource: 'Analytical test limits', combinations };
}

function near(actual, expected, label) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= 1e-6 * Math.max(1, Math.abs(expected)), `${label}: ${actual} vs ${expected}`);
}

function vector(actual, expected, label) {
  assert.equal(actual?.length, expected.length, label);
  expected.forEach((component, index) => near(actual[index], component, `${label}[${index}]`));
}

test('equipment wrench keeps signed case factors, offset moment and directional allowable', () => {
  const solved = runCases(fixture(), { occasional: { enabled: true, gx: 0.25, gy: 0, gz: 0.5 } });
  const reference = [100, 0, 200];
  const nozzle = connection('N1', { nodeId: 'A', loadSource: 'NODE_REACTION' }, reference, [combination('SIGNED', term('SUS', 1.5), term('OCC', -0.5))]);
  nozzle.allowables = { ...allowables, F_r: { positive: 10 * weightN, negative: weightN } };
  const result = solveEquipmentFromCases({ ...solved, equipment: { connections: [nozzle] } });
  const record = result.connections.N1.records.SIGNED;
  // OCC accelerates in +X at 0.25 g and in −Z at 0.5 g. Translate the signed
  // combination from A to the equipment point with (A − point) × F.
  const momentY = 1.25 * weightN * lengthMm / 2 - 100 * weightN;
  assert.equal(result.status, 'FAILED');
  assert.equal(record.status, 'FAILED');
  assert.deepEqual(record.wrench.pointMm, reference);
  vector(record.wrench.forceN, [-0.125 * weightN, 0, -1.25 * weightN], 'global force N');
  vector(record.wrench.momentNmm, [0, momentY, 0], 'global moment N·mm');
  vector(record.local.forceN, [-1.25 * weightN, -0.125 * weightN, 0], 'nozzle force N');
  vector(record.local.momentNmm, [0, 0, momentY], 'nozzle moment N·mm');
  near(record.vendor.ratio, 1.25, 'negative allowable governs');
});

test('START and END recover the physical member through code subdivisions without the branch reaction', () => {
  const solved = runCases(fixture(true), {
    code: { edition: 'B31.3-2022', source: 'Analytical test input', sustained_MPa: 138, range_MPa: 207, occasional_MPa: 184, corrosion_mm: 0 },
  });
  assert.ok(Object.keys(solved.input.setup.pieceOf).filter((id) => solved.input.setup.pieceOf[id].segmentId === 'MAIN').length > 1);
  const result = solveEquipmentFromCases({ ...solved, equipment: { connections: [
    connection('START', { memberId: 'MAIN', loadSource: 'MEMBER_END', end: 'START' }, [0, 0, 0]),
    connection('END', { memberId: 'MAIN', loadSource: 'MEMBER_END', end: 'END' }, [lengthMm, 0, 0]),
    connection('ANCHOR', { nodeId: 'A', loadSource: 'NODE_REACTION' }, [0, 0, 0]),
  ] } });
  const { START, END, ANCHOR } = result.connections;
  for (const record of [START.records.GRAVITY, END.records.GRAVITY]) {
    vector(record.wrench.forceN, [0, 0, -weightN / 2], 'fixed-fixed beam end force N');
  }
  vector(START.records.GRAVITY.wrench.momentNmm, [0, weightN * lengthMm / 12, 0], 'start end moment N·mm');
  vector(END.records.GRAVITY.wrench.momentNmm, [0, -weightN * lengthMm / 12, 0], 'finish end moment N·mm');
  vector(ANCHOR.records.GRAVITY.wrench.forceN, [0, 0, -1.5 * weightN], 'aggregate anchor force N');
});

test('rigid members retain weight, keep their original equipment ports, and have no body stress', () => {
  const model = fixture();
  model.nodes.C = { point: { x_mm: 2 * lengthMm, y_mm: 0, z_mm: 0 } };
  model.nodes.D = { point: { x_mm: 3 * lengthMm, y_mm: 0, z_mm: 0 } };
  model.segments.push({ ...segment('R1', 'B', 'C'), rigid: true }, { ...segment('R2', 'D', 'C'), rigid: true });
  const hot = { ...params, deltaT_F: 100 };
  const solved = runCases(model, {
    params: hot,
    code: { edition: 'B31.3-2022', source: 'Analytical test input', sustained_MPa: 138, range_MPa: 207, corrosion_mm: 0 },
  });
  const { input, run } = solved;
  assert.deepEqual(input.geometry.segments.filter(item => item.type === 'RIGID').map(item => item.id), ['R1', 'R2']);
  assert.equal(input.geometry.segments.find(item => item.id === 'R2').startNodeId, 'C');
  const frame = run.results.cases.OPE.frame.results;
  assert.ok(frame.rigidResults.R2);
  assert.equal(frame.rigidResults.R2.nominalMaxEquivalentStressMPa, null);
  for (const id of ['B', 'C', 'D']) {
    near(frame.nodeResults[id].displacement[0], lengthMm * hot.alpha_in_in_F * hot.deltaT_F, `${id} expansion`);
    vector(frame.nodeResults[id].displacement.slice(3), frame.nodeResults.B.displacement.slice(3), `${id} rotation`);
  }
  near(frame.nodeResults.A.reaction[2], 3 * weightN, 'total gravity');
  near(frame.nodeResults.A.reaction[4], -3 * weightN * 1.5 * lengthMm, 'total gravity moment');
  const equipment = solveEquipmentFromCases({ ...solved, equipment: { connections: [
    connection('PORT', { memberId: 'R2', loadSource: 'MEMBER_END', end: 'START' }),
  ] } });
  assert.deepEqual(equipment.connections.PORT.sourcePointMm, [3 * lengthMm, 0, 0]);
  assert.ok(equipment.connections.PORT.records.GRAVITY.wrench);
});

test('a support inserted inside a rigid span retains the original deliberate component weight', async () => {
  const store = useAnalysisStore.getState;
  loadMockModel(store(), 'l-bend');
  store().setSegments(store().segments.map(member => member.id === 'S1' ? { ...member, componentWeight_kg: 20 } : member));
  assert.ok(store().setSegmentRigid('S1', true));
  const { nodes, segments } = store();
  const span = segments.find(member => member.id === 'S1');
  const start = nodes[span.startNode].pos, end = nodes[span.endNode].pos;
  const [x, y, z] = start.map((coordinate, i) => coordinate + (end[i] - coordinate) / 4);
  assert.ok(store().splitSegmentAtPoint('S1', { x, y, z }, 'rest'));
  const parts = store().segments.filter(member => member.rigid);
  assert.deepEqual(parts.map(member => member.id), ['S1-A', 'S1-B']);
  vector(parts.map(member => member.componentWeight_kg), [5, 15], 'mass shares (kg)');
  await lastBackgroundRun();
});

test('catalog insertion uses the picked station, retains endpoint connections and recovers rigid flange loads', () => {
  const raw = {
    nodes: { A: { pos: [0, 0, 0], type: 'anchor' }, B: { pos: [2000, 0, 0], type: 'free' } },
    segments: [{ id: 'MAIN', startNode: 'A', endNode: 'B', compType: 'PIPE', length_mm: 2000,
      pipe: { od_mm: 219.1, wall_mm: 8.18, materialDensity_kg_m3: 7850 },
      contents: { fluidDensity_kg_m3: 0 }, insulation: { thickness_mm: 0 } }],
    fittingData: {}, equipmentConfig: { connections: [{ id: 'P1', memberId: 'MAIN', end: 'END' }] },
  };
  const { rows } = catalogForMember(raw.segments[0]);
  const flange = rows.find(row => row.name === 'Weldneck Flange' && row.rating === 150);
  assert.equal(flange.length_mm, 102);
  assert.equal(flange.weight_kg, 17.7); // PCD, the bare flange (S5b); LOADCALC lists 20
  const result = insertCatalogRigid(raw, 'MAIN', [750, 0, 8], flange.id);
  assert.deepEqual(result.patch.nodes['MAIN~inlet'].pos, [699, 0, 0]);
  assert.deepEqual(result.patch.nodes['MAIN~outlet'].pos, [801, 0, 0]);
  assert.equal(result.patch.equipmentConfig.connections[0].memberId, 'MAIN~pipe');
  assert.equal(raw.segments.length, 1);
  const model = build3DSimplifiedModelContract({ ...result.patch, params, verticalAxis: 'Z' });
  const body = model.segments.find(member => member.id === result.rigidId);
  assert.equal(body.type, 'FLANGE');
  assert.equal(body.rigid, true);
  assert.equal(body.provenance.masterDbRowId, flange.id);
  near(segmentMass(body).knownMass_kg, 17.7, 'whole-body mass with no duplicate pipe metal');
  const solved = runCases(model);
  const frame = solved.run.results.cases.SUS.frame.results;
  assert.ok(frame.rigidResults[result.rigidId]);
  const projected = solvePcdLoadCases(model, { params, flangeIds: [result.rigidId] });
  const recovered = projected.cases.find(item => item.id === 'SUS').sections[result.rigidId];
  assert.equal(recovered.stations, 2);
  const tail = model.segments.find(member => member.id === 'MAIN~pipe');
  const moment = segmentMass(tail).knownWeight_N * 1199 / 2;
  near(recovered.bending_Nmm, moment + segmentMass(tail).knownWeight_N * 102 + 17.7 * 9.80665 * 51, 'rigid flange face bending');
});

test('missing OCC and nonconverged contacts cannot supply full-case equipment loads', () => {
  const solved = runCases(fixture());
  const frame = solved.run.results.cases.OPE.frame;
  // Force a specific solver failure at the result interface without depending on
  // a particular mesh or contact iteration count to produce the diagnostic.
  frame.results.contact = { ...frame.results.contact, converged: false };
  frame.results.contactConverged = false;
  const nozzle = connection('N1', { nodeId: 'A', loadSource: 'NODE_REACTION' }, [0, 0, 0], [
    combination('VALID', term('SUS')),
    combination('FAILED_CONTACT', term('OPE')),
    combination('MISSING_OCC', term('SUS'), term('OCC')),
  ]);
  const result = solveEquipmentFromCases({ ...solved, equipment: { connections: [nozzle] } });
  const records = result.connections.N1.records;
  vector(records.VALID.wrench.forceN, [0, 0, -weightN], 'available SUS force N');
  assert.equal(result.status, 'PARTIAL');
  assert.equal(records.FAILED_CONTACT.status, 'UNDEFINED');
  assert.match(records.FAILED_CONTACT.diagnostic, /contact/i);
  assert.equal(records.MISSING_OCC.status, 'UNDEFINED');
  assert.match(records.MISSING_OCC.diagnostic, /OCC/i);
  assert.equal(records.FAILED_CONTACT.wrench, undefined);
  assert.equal(records.MISSING_OCC.wrench, undefined);
});

test('a native case outside the current requested cases cannot contribute to equipment loads', () => {
  const { input, run } = runCases(fixture(), { occasional: { enabled: true, gx: 0.25, gy: 0, gz: 0 } });
  assert.ok(run.results.cases.OCC.frame.results.nodeResults.A);
  const currentInput = { ...input, cases: input.cases.filter((c) => c.id !== 'OCC') };
  const nozzle = connection('N1', { nodeId: 'A', loadSource: 'NODE_REACTION' }, [0, 0, 0], [combination('STALE', term('OCC'))]);
  const result = solveEquipmentFromCases({ input: currentInput, run, equipment: { connections: [nozzle] } });
  assert.deepEqual(result.caseDiagnostics.map((c) => c.id), ['SUS', 'OPE']);
  assert.equal(result.connections.N1.records.STALE.status, 'UNDEFINED');
  assert.match(result.connections.N1.records.STALE.diagnostic, /OCC/i);
});

test('static PCD worker publishes equipment from its solved case while keeping support reactions', async () => {
  const model = fixture();
  const equipment = { connections: [connection('N1', { nodeId: 'A', loadSource: 'NODE_REACTION' }, [0, 0, 0])] };
  const loads = await runTaskInline('pcd-load-case-support-loads', { model, options: { verticalAxis: 'Z', cases: { params }, equipment } });
  const record = loads.equipmentLoads.connections.N1.records.GRAVITY;
  vector(record.wrench.forceN, [0, 0, -weightN], 'worker equipment force N');
  const supportRow = loads.loadCases.cases.find((c) => c.id === 'SUS').rows.find((r) => r.nodeId === 'A');
  near(supportRow.F_N.Z, weightN, 'worker support reaction N');
});

test('equipment, stress, and reactions share a current store run and report across edits and Save/Open', async (t) => {
  const store = useAnalysisStore.getState;
  loadMockModel(store(), 'l-bend');
  await lastBackgroundRun();
  useAnalysisStore.setState({ supportLoadMethod: 'LOAD_CASES_PCD', calcMethod: 'CODE_PCD', nozzleLoadBasis: 'METHOD' });

  const workers = [];
  const originalWorker = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  globalThis.Worker = class {
    postMessage(request) {
      this.request = structuredClone(request);
      workers.push(this);
    }

    terminate() { this.terminated = true; }

    async reply() {
      const { id, task, input } = this.request;
      const result = await runTaskInline(task, input);
      this.onmessage({ data: structuredClone({ id, result }) });
    }
  };
  t.after(() => {
    if (originalWorker) Object.defineProperty(globalThis, 'Worker', originalWorker);
    else delete globalThis.Worker;
  });

  const source = { nodeId: 'A', loadSource: 'NODE_REACTION' };
  const firstPoint = [0, 0, 100];
  const editedPoint = [50, 0, 250];
  const configAt = (point) => ({ connections: [connection('N1', source, point)] });
  store().setEquipmentConfig(configAt(firstPoint));
  const firstRevision = store().analysisRevision;
  assert.equal(workers.length, 1);
  assert.equal(workers[0].request.task, 'pcd-load-case-support-loads');
  assert.equal(store().equipmentLoads, null);

  store().setEquipmentConfig(configAt(editedPoint));
  const editedRevision = store().analysisRevision;
  assert.equal(editedRevision, firstRevision + 1);
  assert.equal(workers.length, 2);
  assert.equal(workers[1].request.task, 'pcd-load-case-support-loads');
  assert.equal(workers[0].terminated, true);
  await workers[1].reply();
  await lastBackgroundRun();

  const { equipmentLoads, codeStress, viewSupportLoads, backgroundRun } = store();
  const sus = viewSupportLoads.loadCases.cases.find((c) => c.id === 'SUS');
  const report = useAppStore.getState().activeReportContext.result;
  const wrench = equipmentLoads.connections.N1.records.GRAVITY.wrench;
  assert.equal(equipmentLoads.revision, editedRevision);
  assert.equal(backgroundRun.revision, editedRevision);
  assert.equal(codeStress.status, 'done');
  assert.equal(codeStress.code, viewSupportLoads.loadCases.code);
  assert.deepEqual(wrench.pointMm, editedPoint);
  const anchor = sus.rows.find((row) => row.nodeId === 'A');
  vector(wrench.forceN, ['X', 'Y', 'Z'].map((axis) => -anchor.F_N[axis]), 'shared case pipe-on-equipment force N');
  assert.deepEqual(report.supportLoads, viewSupportLoads);
  assert.deepEqual(report.equipmentLoads, equipmentLoads);
  assert.equal(report.report.equipmentTable.revision, editedRevision);

  await workers[0].reply();
  assert.equal(store().equipmentLoads, equipmentLoads);
  assert.equal(store().viewSupportLoads, viewSupportLoads);
  assert.equal(useAppStore.getState().activeReportContext.result, report);

  const saved = JSON.parse(JSON.stringify(buildCalc3DProject(store())));
  assert.equal(Object.hasOwn(saved, 'equipmentLoads'), false);
  store().setEquipmentConfig({ connections: [] });
  assert.equal(store().loadCalc3DProject(parseCalc3DProject(saved)), true);
  assert.deepEqual(store().equipmentConfig.connections[0].pointMm, editedPoint);
  if (store().viewSupportLoads?.pending) await workers.at(-1).reply();
  await lastBackgroundRun();
  assert.equal(store().equipmentLoads.revision, store().analysisRevision);
  assert.deepEqual(store().equipmentLoads.connections.N1.records.GRAVITY.wrench.pointMm, editedPoint);
});

test('BM-05 typed vendor wrenches match the independent benchmark for all three equipment nozzles', () => {
  const { geometry, project } = loadBM05();
  const ratings = { E1: 655, E2: 230, E3: 655 };
  const connections = project.connections.map((conn) => {
    const flange = conn.flange;
    const gasket = lookupGasketG(flange.nps, flange.class, flange.gasket);
    return {
      ...conn, loadSource: 'NODE_REACTION', allowableSource: 'BM-05 fixture allowables',
      combinations: conn.combinations.filter((combo) => combo.id === 'VENDOR_CASE'),
      // Supply the benchmark's B16.5 rating and gasket geometry as explicit inputs.
      flange: { ...flange, ratingPsi: ratings[conn.id], gasketDiameterMm: gasket.G_in * 25.4 },
    };
  });
  const input = { geometry, cases: [], find: (id) => id };
  const result = solveEquipmentFromCases({ input, run: { results: { cases: {} } }, equipment: { connections } });
  const expected = Object.entries(benchmark.expected).filter(([key]) => key.includes('.VENDOR_CASE.'));
  assert.equal(expected.length, 99);
  for (const [key, value] of expected) {
    const [connectionId, combinationId, ...fields] = key.split('.');
    const record = result.connections[connectionId]?.records[combinationId];
    const actual = fields.reduce((row, field) => row?.[field], record);
    const tolerance = Math.max(benchmark.tolerance.abs, Math.abs(value) * benchmark.tolerance.relative);
    assert.ok(Number.isFinite(actual) && Math.abs(actual - value) <= tolerance, `${key}: ${actual} vs ${value}`);
  }
});
