// Step 2 of docs/PLAN_MERGE_3D_SOLVER_INTO_3D_CALC.md: the method selector in 3D Calc.
// Lumped methods chosen in 3D Calc give the 3D Solver's numbers exactly under the 3EI
// convention (step 1 parity), 4 × the force under 12EI; per leg keeps its 12EI results and
// gains the 3EI and short-drop options.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runExtendedSolver } from '../src/calc-extended/solver/ExtendedSolver.js';
import { PIPE_SOLVER_MOCKS } from '../src/calc-extended/mocks/pipeSolverMocks.js';
import { solveGC3D } from '../src/solvers/3d/solveGC3D.js';
import {
  CALC_METHODS, DEFAULT_CALC_METHOD, DEFAULT_FORCE_CONVENTION, defaultIgnoreShortDrops,
  applyForceConventionToLegs, runLumpedMethodFor3DCalc, toLumpedMaterial,
} from '../src/core/solvers/gc3d/calcMethods.js';
import { canonicalToGC3D } from '../src/core/geometry/adapters/canonicalToGC3D.js';
import { loadBM01 } from '../src/benchmarking/samples/bm01.js';

const LUMPED = { LUMPED_GUIDED_CANTILEVER: 'GUIDED_CANTILEVER', LUMPED_2D_BUNDLE: '2D_BUNDLE' };

// A 3D Solver fixture as a 3D Calc model and 3D Calc parameters.
function as3DCalc(input) {
  const anchors = new Set([input.anchors.anchor1, input.anchors.anchor2]);
  const nodes = Object.fromEntries(input.nodes.map((n) => [n.id, { pos: [n.x * 304.8, n.y * 304.8, n.z * 304.8], type: anchors.has(n.id) ? 'anchor' : 'elbow' }]));
  const segments = input.segments.map((s) => ({ id: s.id, startNode: s.startNodeId, endNode: s.endNodeId, nps: String(input.inputs.pipeSize), schedule: input.inputs.schedule, material: input.inputs.material }));
  const params = {
    installTemp_F: input.inputs.tInstall ?? 70, designTemp_F: input.inputs.tOperate, Sa_psi: input.constraints.maxStress,
    corrosionAllowance_in: input.inputs.corrosionAllowance ?? 0, millTolerance_pct: input.inputs.millTolerance ?? 0,
  };
  return { model: { nodes, segments }, params };
}

test('3D Calc opens on per leg with 12EI; short drops ignored by default only in the lumped methods', () => {
  assert.equal(DEFAULT_CALC_METHOD, 'PER_LEG');
  assert.equal(DEFAULT_FORCE_CONVENTION, '12EI');
  assert.deepEqual(CALC_METHODS.map((m) => m.id), ['PER_LEG', 'LUMPED_GUIDED_CANTILEVER', 'LUMPED_2D_BUNDLE', 'CODE_PCD']);
  assert.equal(defaultIgnoreShortDrops('PER_LEG'), false);
  assert.equal(defaultIgnoreShortDrops('LUMPED_2D_BUNDLE'), true);
});

for (const fixture of PIPE_SOLVER_MOCKS['3d']) {
  for (const [methodId, methodology] of Object.entries(LUMPED)) {
    test(`selector parity: ${fixture.id} under ${methodId} gives the 3D Solver's axes (3EI) and 4 × force (12EI)`, () => {
      const direct = runExtendedSolver({ ...fixture.inputs, methodology });
      const { model, params } = as3DCalc(fixture.inputs);
      const options = { params, methodId, frictionFactor: fixture.inputs.inputs.frictionFactor, ignoreShortDrops: true, shortDropLimit_ft: fixture.inputs.shortDropLimit_ft };
      const legacy = runLumpedMethodFor3DCalc(model, { ...options, forceConvention: '3EI' });
      assert.deepEqual(legacy.axes, direct.axes);
      assert.equal(legacy.meta.shortDropsIgnored, direct.meta.shortDropsIgnored);
      const axisStatus = ['X', 'Y', 'Z'].map((a) => direct.axes[a].status);
      assert.equal(legacy.status, axisStatus.includes('FAIL') ? 'FAILED' : 'PASSED');
      assert.ok(legacy.diagnostics.some((d) => d.code === 'LUMPED_ROUTE_FLANGE_NOT_RUN'));

      const guided = runLumpedMethodFor3DCalc(model, { ...options, forceConvention: '12EI' });
      for (const axis of ['X', 'Y', 'Z']) {
        assert.equal(guided.axes[axis].force, direct.axes[axis].force * 4, `${axis} force`);
        assert.equal(guided.axes[axis].stress, direct.axes[axis].stress, `${axis} stress`);
      }
      assert.equal(guided.meta.forceConvention, '12EI');
    });
  }
}

test('lumped methods refuse BM-01 (three anchors) and a route that mixes pipe sizes', () => {
  const { nodes, segments } = canonicalToGC3D(loadBM01(), { params: {} });
  const bm01 = runLumpedMethodFor3DCalc({ nodes, segments }, { params: { Sa_psi: 20000 }, methodId: 'LUMPED_GUIDED_CANTILEVER' });
  assert.equal(bm01.status, 'NOT_QUALIFIED');
  assert.ok(bm01.diagnostics.some((d) => ['LUMPED_ROUTE_NEEDS_TWO_ANCHORS', 'LUMPED_ROUTE_MIXED_PIPE'].includes(d.code)));

  const { model, params } = as3DCalc(PIPE_SOLVER_MOCKS['3d'][0].inputs);
  model.segments[0] = { ...model.segments[0], nps: '4' };
  const mixed = runLumpedMethodFor3DCalc(model, { params, methodId: 'LUMPED_GUIDED_CANTILEVER' });
  assert.equal(mixed.diagnostics[0].code, 'LUMPED_ROUTE_MIXED_PIPE');
});

test('3D Calc material names map to the lumped-route material tables', () => {
  assert.equal(toLumpedMaterial('A106-B'), 'Carbon Steel');
  assert.equal(toLumpedMaterial('Carbon steels, C ≤ 0.3%'), 'Carbon Steel');
  assert.equal(toLumpedMaterial('A312-TP316L'), 'Austenitic Stainless Steel 18 Cr 8 Ni');
  assert.equal(toLumpedMaterial('Austenitic steels (TP304, 310, 316, 321, 347)'), 'Austenitic Stainless Steel 18 Cr 8 Ni');
});

// Per leg: anchor, 240 in X, 24 in vertical drop, 360 in Y, anchor (6 in Sch 40).
const base = { E_psi: 27600000, alpha_in_in_F: 6.5e-6, deltaT_F: 280, Sc_psi: 20000, Sh_psi: 20000, f: 1, Sa_psi: 30000, expansionRule: 'TOTAL_RUN' };
const perLegPayload = (params = {}) => ({
  nodes: {
    N1: { pos: [0, 0, 0], type: 'anchor' }, N2: { pos: [240 * 25.4, 0, 0], type: 'elbow' },
    N3: { pos: [240 * 25.4, 0, 24 * 25.4], type: 'elbow' }, N4: { pos: [240 * 25.4, 360 * 25.4, 24 * 25.4], type: 'anchor' },
  },
  segments: [
    { id: 'S1', startNode: 'N1', endNode: 'N2', length_in: 240, od_in: 6.625, wt_in: 0.28, axis: 'X', compType: 'PIPE' },
    { id: 'S2', startNode: 'N2', endNode: 'N3', length_in: 24, od_in: 6.625, wt_in: 0.28, axis: 'Z', compType: 'PIPE' },
    { id: 'S3', startNode: 'N3', endNode: 'N4', length_in: 360, od_in: 6.625, wt_in: 0.28, axis: 'Y', compType: 'PIPE' },
  ],
  params: { ...base, ...params }, fittingData: {}, includeSIF: false, shortDropLimit_ft: 3,
});

test('per leg: the short-drop option drops a vertical leg ≤ the limit from the check, with a warning; off by default', () => {
  const counted = solveGC3D(perLegPayload());
  assert.ok(counted.results.legResults.some((leg) => leg.legId === 'S2'));
  assert.ok(!counted.diagnostics.some((d) => d.code === 'GC3D_SHORT_DROPS_IGNORED'));

  const ignored = solveGC3D(perLegPayload({ ignoreShortDrops: true, verticalAxis: 'Z' }));
  assert.ok(!ignored.results.legResults.some((leg) => leg.legId === 'S2'));
  assert.deepEqual(ignored.diagnostics.find((d) => d.code === 'GC3D_SHORT_DROPS_IGNORED').data.legIds.length, 1);
  // The other legs are unchanged.
  for (const id of ['S1', 'S3']) {
    assert.deepEqual(ignored.results.legResults.find((l) => l.legId === id), counted.results.legResults.find((l) => l.legId === id));
  }
});

test('per leg: the 3EI convention reports ¼ of the 12EI force; moment and stress unchanged', () => {
  const { legResults } = solveGC3D(perLegPayload()).results;
  const legacy = applyForceConventionToLegs(legResults, '3EI');
  legacy.forEach((leg, i) => {
    assert.equal(leg.F_lbf, legResults[i].F_lbf / 4);
    assert.equal(leg.M_inlbf, legResults[i].M_inlbf);
    assert.equal(leg.Sb_psi, legResults[i].Sb_psi);
  });
  assert.equal(applyForceConventionToLegs(legResults, '12EI'), legResults);
});
