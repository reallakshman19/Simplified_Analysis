// Step 1 of docs/PLAN_MERGE_3D_SOLVER_INTO_3D_CALC.md: a 3D Calc model run through the
// lumped-route method gives exactly what Pipe Solver › 3D Solver gives today, for every
// 3D Solver fixture and both methods. The pinned numbers are the fixtures' own expectations.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runExtendedSolver } from '../src/calc-extended/solver/ExtendedSolver.js';
import { PIPE_SOLVER_MOCKS } from '../src/calc-extended/mocks/pipeSolverMocks.js';
import { gc3dToLumpedRoute, runLumpedRoute } from '../src/core/solvers/gc3d/lumpedRouteAdapter.js';
import { MOCK_MODELS } from '../src/3d-analysis/mockModels.js';
import { loadBM01 } from '../src/benchmarking/samples/bm01.js';
import { canonicalToGC3D } from '../src/core/geometry/adapters/canonicalToGC3D.js';

const METHODS = ['GUIDED_CANTILEVER', '2D_BUNDLE'];
const close = (actual, expected, label) => {
  if (expected === null || typeof expected !== 'number') return assert.equal(actual, expected, label);
  assert.ok(Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected)), `${label}: ${actual} vs ${expected}`);
};

// A 3D Solver fixture (feet, explicit anchors) as a 3D Calc model (mm, anchor node types).
function asGc3dModel(input) {
  const anchorIds = new Set([input.anchors.anchor1, input.anchors.anchor2]);
  const nodes = Object.fromEntries(input.nodes.map((n) => [n.id, { pos: [n.x * 304.8, n.y * 304.8, n.z * 304.8], type: anchorIds.has(n.id) ? 'anchor' : 'elbow' }]));
  const segments = input.segments.map((s) => ({ id: s.id, startNode: s.startNodeId, endNode: s.endNodeId }));
  return { nodes, segments };
}
const settingsOf = (input, methodology) => ({
  ...input.inputs, vessel: input.vessel, boundaryMovement: input.boundaryMovement,
  maxStress: input.constraints.maxStress, shortDropLimit_ft: input.shortDropLimit_ft, methodology,
});

for (const fixture of PIPE_SOLVER_MOCKS['3d']) {
  for (const methodology of METHODS) {
    test(`parity: 3D Solver ${fixture.id} (${methodology}) gives the same result from a 3D Calc model`, () => {
      const direct = runExtendedSolver({ ...fixture.inputs, methodology });
      const bridged = gc3dToLumpedRoute(asGc3dModel(fixture.inputs), settingsOf(fixture.inputs, methodology));
      assert.equal(bridged.ok, true);
      assert.deepEqual(bridged.payload.anchors, fixture.inputs.anchors, 'anchor order');
      const viaCalc = runExtendedSolver(bridged.payload);
      const expected = fixture.expectations[methodology];
      for (const result of [direct, viaCalc]) {
        assert.equal(result.status, expected.status);
        for (const axis of ['X', 'Y', 'Z']) {
          for (const key of Object.keys(expected.axes[axis])) close(result.axes[axis][key], expected.axes[axis][key], `${axis}.${key}`);
        }
        assert.equal(result.meta.shortDropsIgnored, expected.meta.shortDropsIgnored);
        assert.equal(result.mist.status, expected.mist.status);
        close(result.mist.interactionRatio, expected.mist.interactionRatio, 'MIST ratio');
        assert.equal(result.flange.status, expected.flange.status);
        if (expected.flange.equivalentLoad !== undefined) close(result.flange.equivalentLoad, expected.flange.equivalentLoad, 'flange load');
      }
      assert.deepEqual(viaCalc.axes, direct.axes);
    });
  }
}

test('3D Calc Z-shape mock maps to the lumped route: net run and bending legs per axis', () => {
  const zShape = MOCK_MODELS.find((m) => m.id === 'z-shape').build();
  const settings = { material: 'Carbon Steel', pipeSize: 6, schedule: '40', tInstall: 70, tOperate: 300, frictionFactor: 0.3, maxStress: 20000, vessel: PIPE_SOLVER_MOCKS['3d'][0].inputs.vessel, shortDropLimit_ft: 3, methodology: 'GUIDED_CANTILEVER' };
  const result = runLumpedRoute(zShape, settings);
  // 216 in X, 240 in Y, 168 in X: net 32 ft X and 20 ft Y; X is resisted by the 20 ft Y leg,
  // Y by the 32 ft of X legs, Z by all 52 ft.
  close(result.axes.X.netDiff, 32, 'net X');
  close(result.axes.Y.netDiff, 20, 'net Y');
  close(result.axes.X.bendingLeg, 20, 'leg X');
  close(result.axes.Y.bendingLeg, 32, 'leg Y');
  close(result.axes.Z.bendingLeg, 52, 'leg Z');
  assert.ok(result.axes.X.stress > 0 && result.axes.Y.stress > 0);
});

test('BM-01 (tee, three anchors) is refused by the lumped route with the reason', () => {
  const { nodes, segments } = canonicalToGC3D(loadBM01(), { params: {} });
  const result = runLumpedRoute({ nodes, segments }, {});
  assert.equal(result.status, 'NOT_QUALIFIED');
  assert.equal(result.diagnostics[0].code, 'LUMPED_ROUTE_NEEDS_TWO_ANCHORS');
});
