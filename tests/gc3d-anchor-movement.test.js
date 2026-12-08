// Step 3 of docs/PLAN_MERGE_3D_SOLVER_INTO_3D_CALC.md: an anchor can carry an imposed movement
// (nozzle growth, settlement), used by every method. The pipe absorbs the mismatch between its
// free thermal growth and how far one anchor moved relative to the other.
import test from 'node:test';
import assert from 'node:assert/strict';
import { solveGC3D } from '../src/solvers/3d/solveGC3D.js';
import { anchorMovement, anchorMovementRange } from '../src/core/solvers/gc3d/expansionRules.js';
import { runLumpedMethodFor3DCalc } from '../src/core/solvers/gc3d/calcMethods.js';
import { PIPE_SOLVER_MOCKS } from '../src/calc-extended/mocks/pipeSolverMocks.js';

const near = (actual, expected, label, tol = 1e-9) => assert.ok(Math.abs(actual - expected) <= tol * Math.max(1, Math.abs(expected)), `${label}: ${actual} vs ${expected}`);

test('anchor movement reads only anchors; the range is max − min per axis', () => {
  assert.deepEqual(anchorMovement({ type: 'anchor', imposedMovement_in: { x: 0.5, z: -0.25 } }), { X: 0.5, Y: 0, Z: -0.25 });
  assert.deepEqual(anchorMovement({ type: 'elbow', imposedMovement_in: { x: 1 } }), { X: 0, Y: 0, Z: 0 });
  const nodes = {
    A: { type: 'anchor', imposedMovement_in: { x: 0.2 } }, B: { type: 'anchor', imposedMovement_in: { x: -0.3, y: 0.1 } },
    C: { type: 'elbow', imposedMovement_in: { x: 9 } },
  };
  const range = anchorMovementRange(nodes);
  near(range.X, 0.5, 'X'); near(range.Y, 0.1, 'Y'); near(range.Z, 0, 'Z');
});

// Per leg: anchor N1, 240 in along X, 120 in along Y, anchor N3 (6 in Sch 40).
const alpha = 6.5e-6;
const deltaT = 280;
const growthX = alpha * 240 * deltaT;
const lBend = (rule, movement) => ({
  nodes: {
    N1: { pos: [0, 0, 0], type: 'anchor' },
    N2: { pos: [240 * 25.4, 0, 0], type: 'elbow' },
    N3: { pos: [240 * 25.4, 120 * 25.4, 0], type: 'anchor', ...(movement ? { imposedMovement_in: movement } : {}) },
  },
  segments: [
    { id: 'S1', startNode: 'N1', endNode: 'N2', length_in: 240, od_in: 6.625, wt_in: 0.28, axis: 'X', compType: 'PIPE' },
    { id: 'S2', startNode: 'N2', endNode: 'N3', length_in: 120, od_in: 6.625, wt_in: 0.28, axis: 'Y', compType: 'PIPE' },
  ],
  params: { E_psi: 27600000, alpha_in_in_F: alpha, deltaT_F: deltaT, Sc_psi: 20000, Sh_psi: 20000, f: 1, Sa_psi: 30000, expansionRule: rule },
  fittingData: {}, includeSIF: false,
});
const leg = (result, id) => result.results.legResults.find((l) => l.legId === id);

test('per leg, net rule: an anchor moving with the growth relieves the leg; against it doubles it', () => {
  const base = solveGC3D(lBend('ANCHOR_NET'));
  assert.ok(leg(base, 'S2').Sb_psi > 0);
  const withGrowth = solveGC3D(lBend('ANCHOR_NET', { x: growthX }));
  near(leg(withGrowth, 'S2').Sb_psi, 0, 'S2 relieved', 1e-6);
  const against = solveGC3D(lBend('ANCHOR_NET', { x: -growthX }));
  near(leg(against, 'S2').Sb_psi, 2 * leg(base, 'S2').Sb_psi, 'S2 doubled');
  // The X leg takes Y growth only; the X movement does not change it.
  near(leg(against, 'S1').Sb_psi, leg(base, 'S1').Sb_psi, 'S1 unchanged');
});

test('per leg, total run: the relative anchor movement is added to every leg across the axis', () => {
  const base = solveGC3D(lBend('TOTAL_RUN'));
  const moved = solveGC3D(lBend('TOTAL_RUN', { z: 0.5 }));
  assert.equal(leg(base, 'S1').Sb_psi > 0, true);
  assert.ok(leg(moved, 'S1').Sb_psi > leg(base, 'S1').Sb_psi);
  const trace = moved.formulas.find((f) => f.values?.anchorMovementRange_in);
  near(trace.values.anchorMovementRange_in.Z, 0.5, 'range Z');
});

test('zero or absent movement leaves per-leg results unchanged', () => {
  for (const rule of ['ANCHOR_NET', 'TOTAL_RUN']) {
    assert.deepEqual(solveGC3D(lBend(rule, { x: 0, y: 0, z: 0 })).results, solveGC3D(lBend(rule)).results, rule);
  }
});

// Lumped route on the 3D Solver's L fixture, as a 3D Calc model.
function lFixture(movement) {
  const input = PIPE_SOLVER_MOCKS['3d'][0].inputs;
  const anchors = new Set([input.anchors.anchor1, input.anchors.anchor2]);
  const nodes = Object.fromEntries(input.nodes.map((n) => [n.id, {
    pos: [n.x * 304.8, n.y * 304.8, n.z * 304.8], type: anchors.has(n.id) ? 'anchor' : 'elbow',
    ...(n.id === input.anchors.anchor2 && movement ? { imposedMovement_in: movement } : {}),
  }]));
  const segments = input.segments.map((s) => ({ id: s.id, startNode: s.startNodeId, endNode: s.endNodeId, nps: String(input.inputs.pipeSize), schedule: input.inputs.schedule, material: input.inputs.material }));
  const params = { installTemp_F: 70, designTemp_F: input.inputs.tOperate, Sa_psi: input.constraints.maxStress, corrosionAllowance_in: 0, millTolerance_pct: 0 };
  return { model: { nodes, segments }, params, input };
}

for (const methodId of ['LUMPED_GUIDED_CANTILEVER', 'LUMPED_2D_BUNDLE']) {
  test(`lumped (${methodId}): delta per axis is |net·e + m1 − m2|`, () => {
    const options = (params) => ({ params, methodId, forceConvention: '3EI', frictionFactor: 0.3, ignoreShortDrops: true, shortDropLimit_ft: 3 });
    const { model: m0, params } = lFixture();
    const base = runLumpedMethodFor3DCalc(m0, options(params));
    const e = base.meta.e;
    const a1 = m0.nodes[PIPE_SOLVER_MOCKS['3d'][0].inputs.anchors.anchor1].pos;
    const a2 = m0.nodes[PIPE_SOLVER_MOCKS['3d'][0].inputs.anchors.anchor2].pos;
    const netX = (a2[0] - a1[0]) / 304.8;
    const move = { x: 0.4, y: -0.2, z: 0.3 };
    const { model } = lFixture(move);
    const moved = runLumpedMethodFor3DCalc(model, options(params));
    near(moved.axes.X.delta, Math.abs(netX * e - move.x), 'X delta', 1e-6);
    near(moved.axes.Z.delta, Math.abs(0 * e - move.z), 'Z delta', 1e-6);
    assert.ok(moved.diagnostics.some((d) => d.code === 'LUMPED_ROUTE_ANCHOR_MOVEMENT'));
    // Anchor 2 moving exactly with the free growth leaves nothing to absorb along X.
    const { model: relieved } = lFixture({ x: netX * e });
    near(runLumpedMethodFor3DCalc(relieved, options(params)).axes.X.delta, 0, 'X relieved', 1e-6);
  });
}
