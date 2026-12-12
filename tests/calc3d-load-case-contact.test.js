// Load cases (PCD) with contact and friction (step S6a of docs/PLAN_3D_ONE_TAB_2026-12-10.md).
// The gates are hand statics and LOADCALC's three-moment method, not PCD's own fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { solveSupportLoads } from '../src/3d-analysis/solvers/supportLoadMethods.js';
import { solveLoadCaseSupportLoads } from '../src/3d-analysis/solvers/loadCaseSupportLoads.js';
import { solvePcdLoadCases } from '../src/3d-analysis/solvers/pcdLoadCases.js';
import { solvePcdFrameSupportLoads } from '../src/3d-analysis/solvers/pcdFrameSupportLoads.js';
import { segmentMass } from '../src/3d-analysis/solvers/segmentMass.js';
import { applyWeightDefaults } from '../src/3d-analysis/solvers/weightDefaults.js';
import { supportLoadOptionsOf } from '../src/3d-analysis/store/supportLoadOptions.js';
import { runTaskInline } from '../src/3d-analysis/run/tasks.js';
import { findMethod } from '../src/3d-analysis/methods/registry.js';
import { frameAnchorLoads } from '../src/core/solvers/gc3d/nozzleAnchorLoads.js';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { useAppStore } from '../src/store/appStore.js';
import { MOCK_MODELS, loadMockModel } from '../src/3d-analysis/mockModels.js';

const pipe = { od_mm: 168.3, wall_mm: 7.11, materialDensity_kg_m3: 7850 }; // 6" Sch 40, empty, bare
const node = (id, x, y = 0, z = 0) => [id, { id, point: { x_mm: x, y_mm: y, z_mm: z } }];
const seg = (id, startNode, endNode, length_mm) => ({ id, type: 'PIPE', startNode, endNode, length_mm, pipe, contents: { fluidDensity_kg_m3: 0 }, insulation: { thickness_mm: 0 } });
const ALL = { x: true, y: true, z: true, rx: true, ry: true, rz: true };
const sup = (nodeId, type, restraint, extra = {}) => ({ id: `SUP-${nodeId}`, nodeId, type, restraint, ...extra });
const w = segmentMass(seg('w', 'a', 'b', 1000)).knownWeight_N / 1000; // N/mm
const COLD = { params: { E_psi: 29.5e6, alpha_in_in_F: 6.5e-6, deltaT_F: 0 } };
const near = (actual, expected, label, tol = 0.01) => assert.ok(Math.abs(actual - expected) <= tol, `${label}: ${actual} vs ${expected}`);
const row = (r, caseId, nodeId) => r.loadCases.cases.find((c) => c.id === caseId).rows.find((x) => x.nodeId === nodeId);
const at = (r, nodeId) => r.supportReactions.find((s) => s.nodeId === nodeId);

// Two spans, 8 m and 2 m, on three rests: the end rest would pull down, so it lifts off.
const twoSpan = () => ({
  nodes: Object.fromEntries([node('A', 0), node('B', 8000), node('C', 10000)]),
  segments: [seg('S1', 'A', 'B', 8000), seg('S2', 'B', 'C', 2000)],
  supports: [sup('A', 'rest', { x: true, y: true, z: true, rx: true }), sup('B', 'rest', { y: true, z: true }), sup('C', 'rest', { z: true })],
});

test('lift-off: the short end span lifts off; A and B match hand statics and three-moment', () => {
  const r = solveLoadCaseSupportLoads(twoSpan(), { cases: COLD });
  const RA = w * (8000 / 2 - 2000 ** 2 / (2 * 8000)), RB = w * 10000 - RA; // beam A-B with a 2 m overhang
  near(at(r, 'A').reaction_N, RA, 'A'); near(at(r, 'B').reaction_N, RB, 'B'); near(at(r, 'C').reaction_N, 0, 'C');
  assert.equal(at(r, 'C').released, true);
  assert.equal(row(r, 'SUS', 'C').state, 'lifted off');
  assert.ok(row(r, 'SUS', 'C').clearance_mm > 0);
  assert.ok(r.diagnostics.some((d) => d.code === 'SUPPORT_LOAD_LIFTS_OFF'));
  const tm = solveSupportLoads(twoSpan(), { method: 'THREE_MOMENT' });
  for (const id of ['A', 'B', 'C']) near(at(r, id).reaction_N, at(tm, id).reaction_N, `three-moment ${id}`, 0.01 * Math.max(1, Math.abs(at(tm, id).reaction_N)));
  // The two-way frame pulls C down instead.
  assert.ok(solvePcdFrameSupportLoads(twoSpan()).supportReactions.find((s) => s.nodeId === 'C').pullsDown);
});

test('gap: a rest with a gap the pipe never closes carries nothing; with no gap it carries one span (fixed ends)', () => {
  const model = (gap_mm) => ({
    nodes: Object.fromEntries([node('A', 0), node('B', 6000), node('C', 12000)]),
    segments: [seg('S1', 'A', 'B', 6000), seg('S2', 'B', 'C', 6000)],
    supports: [sup('A', 'anchor', ALL), sup('B', 'rest', { z: true }, { gap_mm }), sup('C', 'anchor', ALL)],
  });
  const closed = solveLoadCaseSupportLoads(model(0), { cases: COLD }), open = solveLoadCaseSupportLoads(model(100), { cases: COLD });
  near(at(closed, 'B').reaction_N, w * 6000, 'B, no gap'); near(at(closed, 'A').reaction_N, w * 3000, 'A, no gap');
  near(at(open, 'B').reaction_N, 0, 'B, 100 mm gap'); near(at(open, 'A').reaction_N, w * 6000, 'A, 100 mm gap');
  assert.equal(row(open, 'SUS', 'B').state, 'lifted off');
  near(row(open, 'SUS', 'B').gap_mm, 100, 'gap shown');
});

test('an open vertical rest still transfers line-stop and guide loads on a cantilever', async () => {
  const length = 6000, movementIn = 0.5;
  const params = { ...COLD.params, deltaT_F: 100 };
  const solve = (restraint) => runTaskInline('pcd-load-case-support-loads', {
    model: {
      nodes: Object.fromEntries([node('A', 0), node('B', length)]),
      segments: [seg('AB', 'A', 'B', length)],
      supports: [sup('A', 'anchor', ALL), sup('B', 'rest', { z: true, ...restraint }, { gap_mm: 100 })],
    },
    options: { verticalAxis: 'Z', cases: { params, movements_in: { A: { y: movementIn } } } },
  });
  const open = row(await solve({}), 'OPE', 'B');
  const restrained = row(await solve({ x: true, y: true }), 'OPE', 'B');
  for (const result of [open, restrained]) {
    assert.equal(result.state, 'lifted off');
    assert.equal(result.contactAxis, 'z');
    near(result.F_N.Z, 0, 'no vertical reaction');
  }
  assert.deepEqual(open.fixedDofs, []);
  assert.deepEqual(restrained.fixedDofs, ['x', 'y']);

  const E = params.E_psi * 0.006894757293168;
  const strain = params.alpha_in_in_F * params.deltaT_F;
  const delta = movementIn * 25.4;
  const bore = pipe.od_mm - 2 * pipe.wall_mm;
  const area = Math.PI * (pipe.od_mm ** 2 - bore ** 2) / 4;
  const inertia = Math.PI * (pipe.od_mm ** 4 - bore ** 4) / 64;
  near(open.move_mm.X, strain * length, 'free thermal expansion');
  near(open.move_mm.Y, delta, 'free lateral translation');
  near(restrained.move_mm.X, 0, 'line stop suppresses axial movement');
  near(restrained.move_mm.Y, 0, 'guide suppresses lateral movement');
  near(restrained.F_N.X, -E * area * strain, 'line-stop reaction');
  near(restrained.F_N.Y, -3 * E * inertia * delta / length ** 3, 'guide reaction');
});

test('friction: in OPE each rest slides with mu x N, and the anchor takes their sum', () => {
  const mu = 0.3;
  const model = {
    nodes: Object.fromEntries([node('A', 0), node('B', 3000), node('C', 6000), node('D', 9000)]),
    segments: [seg('S1', 'A', 'B', 3000), seg('S2', 'B', 'C', 3000), seg('S3', 'C', 'D', 3000)],
    supports: [sup('A', 'anchor', ALL), ...['B', 'C', 'D'].map((id) => sup(id, 'rest', { y: true, z: true }, { frictionFactor: mu }))],
  };
  const r = solveLoadCaseSupportLoads(model, { cases: { params: { E_psi: 29.5e6, alpha_in_in_F: 6.5e-6, deltaT_F: 300 } } });
  let sum = 0;
  for (const id of ['B', 'C', 'D']) {
    const ope = row(r, 'OPE', id);
    assert.equal(ope.state, 'sliding', id);
    assert.deepEqual(ope.fixedDofs, ['y', 'z'], 'sliding friction does not fix X');
    near(Math.abs(ope.F_N.X), mu * ope.F_N.Z, `friction ${id}`, 1e-6 * ope.F_N.Z);
    assert.ok(ope.F_N.X < 0, `${id} friction resists the growth (+X)`);
    assert.ok(ope.move_mm.X > 0, `${id} grows away from the anchor`);
    sum += ope.F_N.X;
  }
  near(row(r, 'OPE', 'A').F_N.X, -sum, 'anchor takes the sum', 1e-6);
  near(r.summary.totalReaction_N, w * 9000, 'SUS total = weight');

  const without = solveLoadCaseSupportLoads(model, { cases: {
    params: { E_psi: 29.5e6, alpha_in_in_F: 6.5e-6, deltaT_F: 300 }, includeFriction: false,
  } });
  assert.equal(without.loadCases.includeFriction, false);
  for (const id of ['B', 'C', 'D']) {
    const solved = row(without, 'OPE', id);
    near(solved.F_N.X, 0, `${id} frictionless axial reaction`);
    near(solved.F_N.Z, row(r, 'OPE', id).F_N.Z, `${id} retains bearing load`);
    assert.deepEqual(solved.fixedDofs, ['y', 'z']);
  }
  assert.ok(model.supports.slice(1).every(support => support.frictionFactor === mu));
});

test('OCC: a 0.2 g load along X goes to the anchor when the rests have no friction', () => {
  const model = {
    nodes: Object.fromEntries([node('A', 0), node('B', 6000), node('C', 12000)]),
    segments: [seg('S1', 'A', 'B', 6000), seg('S2', 'B', 'C', 6000)],
    supports: [sup('A', 'anchor', ALL), sup('B', 'rest', { y: true, z: true }), sup('C', 'rest', { y: true, z: true })],
  };
  const r = solveLoadCaseSupportLoads(model, { cases: { ...COLD, occasional: { enabled: true, gx: 0.2, gy: 0, gz: 0 } } });
  assert.deepEqual(r.loadCases.cases.map((c) => c.id), ['SUS', 'OPE', 'OCC']);
  near(row(r, 'OCC', 'A').F_N.X, -0.2 * w * 12000, 'anchor Fx');
  for (const id of ['A', 'B', 'C']) near(row(r, 'OCC', id).F_N.Z, row(r, 'SUS', id).F_N.Z, `OCC vertical = SUS at ${id}`, 1e-6);
});

test('every mock: with no friction and no lift-off, SUS equals the Frame (PCD) weight case (BM-01 has rests and guides)', () => {
  const compared = [];
  for (const mock of MOCK_MODELS) {
    loadMockModel(useAnalysisStore.getState(), mock.id);
    const s = useAnalysisStore.getState(), raw = useAppStore.getState().activeReportContext.input.model;
    const filled = s.weightDefaults?.enabled ? applyWeightDefaults(raw, s.weightDefaults).model : raw;
    const model = { ...filled, supports: filled.supports.map((x) => ({ ...x, frictionFactor: null, gap_mm: null })) };
    const frame = solvePcdFrameSupportLoads(model, { verticalAxis: s.verticalAxis });
    if (frame.supportReactions.some((x) => x.pullsDown)) continue;
    // An elastic support redistributes weight when the pipe modulus changes.
    // Match the legacy weight frame's modulus and corner geometry for this comparison.
    const params = { ...s.params, E_psi: frame.frame.modulusMPa / 0.006894757293168 };
    const r = solveLoadCaseSupportLoads(model, { verticalAxis: s.verticalAxis,
      cases: { params, elbows: 'CHORDS', pressureAxialBasis: 'MEMBRANE_ONLY' } });
    for (const f of frame.supportReactions) near(at(r, f.nodeId).knownReaction_N, f.knownReaction_N, `${mock.id} ${f.supportId}`, 1e-6 * Math.max(1, Math.abs(f.knownReaction_N)) + 1e-3);
    assert.ok(frame.summary.knownReaction_N > 0, `${mock.id} has weight`);
    compared.push(mock.id);
  }
  assert.ok(compared.includes('bm01') && compared.length >= 5, `compared ${compared}`);
});

test('nozzle basis: the OPE anchor loads carry their own basis; OPE − SUS is kept', () => {
  const model = {
    nodes: Object.fromEntries([node('A', 0), node('B', 6000), node('C', 6000, 4000)]),
    segments: [seg('S1', 'A', 'B', 6000), seg('S2', 'B', 'C', 4000)],
    supports: [sup('A', 'anchor', ALL), sup('B', 'rest', { z: true }, { frictionFactor: 0.3 }), sup('C', 'anchor', ALL)],
  };
  // Frame (PCD) draws corners as chords, so Load cases (PCD) is compared with sharp corners.
  const run = solvePcdLoadCases(model, { params: { E_psi: 29.5e6, alpha_in_in_F: 6.5e-6, deltaT_F: 200 }, elbows: 'CHORDS' });
  assert.equal(run.status, 'CALCULATED');
  const loads = frameAnchorLoads('A', run);
  assert.equal(loads.basis, 'LOAD_CASES_PCD_OPE');
  const ope = row({ loadCases: run }, 'OPE', 'A'), sus = row({ loadCases: run }, 'SUS', 'A');
  near(loads.signed.F_N.X, -ope.F_N.X, 'load on the anchor = minus the reaction', 1e-6);
  near(loads.heatOnly.F_lbf.Z, -(ope.F_N.Z - sus.F_N.Z) / 4.4482216152605, 'OPE − SUS', 1e-6);
});

test('wiring: the method is a background Solver; only it adds case inputs to the cache key; the worker task runs', async () => {
  assert.equal(findMethod('supportLoad', 'LOAD_CASES_PCD').group, 'Solver');
  const state = { supportLoadMethod: 'THREE_MOMENT', verticalAxis: 'Z', weightDefaults: null, params: { E_psi: 1 }, nodes: {}, loadCases: null };
  assert.deepEqual(supportLoadOptionsOf(state), { method: 'THREE_MOMENT', verticalAxis: 'Z', weightDefaults: null });
  const options = supportLoadOptionsOf({ ...state, supportLoadMethod: 'LOAD_CASES_PCD', nodes: { A: { imposedMovement_in: { x: 1 } } }, loadCases: { occasional: { enabled: true, gx: 0.1 } } });
  assert.deepEqual(options.cases.movements_in, { A: { x: 1 } });
  assert.equal(options.cases.occasional.gx, 0.1);
  assert.equal(solveSupportLoads(twoSpan(), { method: 'LOAD_CASES_PCD' }).pending, true);
  const done = await runTaskInline('pcd-load-case-support-loads', { model: twoSpan(), options: { method: 'LOAD_CASES_PCD', verticalAxis: 'Z', cases: COLD } });
  assert.equal(at(done, 'C').released, true);
});
