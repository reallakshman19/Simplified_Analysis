// Step S3b (nozzle part) of docs/PLAN_3D_ONE_TAB_2026-12-10.md: anchor loads from the PCD frame
// with heat, weight and imposed anchor movement. Independent checks: closed-form hand cases and
// an L-bend solved here by the flexibility (unit-load) method, which shares no code with PCD.
import test from 'node:test';
import assert from 'node:assert/strict';
import { solveNozzleFrameLoads } from '../src/3d-analysis/solvers/nozzleFrameLoads.js';
import { solvePcdFrameSupportLoads } from '../src/3d-analysis/solvers/pcdFrameSupportLoads.js';

const OD = 168.3, WALL = 7.11, ID = OD - 2 * WALL;
const A = (Math.PI / 4) * (OD ** 2 - ID ** 2), I = (Math.PI / 64) * (OD ** 4 - ID ** 4);
const params = { E_psi: 27e6, alpha_in_in_F: 6.72e-6, deltaT_F: 380 };
const E = 27e6 * 0.006894757293168, EPS = 6.72e-6 * 380;
const pipe = { od_mm: OD, wall_mm: WALL, materialDensity_kg_m3: 7850 };
const at = (id, x, y = 0, z = 0) => [id, { id, point: { x_mm: x, y_mm: y, z_mm: z } }];
const seg = (id, a, b, length_mm) => ({ id, type: 'PIPE', startNode: a, endNode: b, length_mm, pipe, contents: { fluidDensity_kg_m3: 0 }, insulation: { thickness_mm: 0 } });
const anchor = (nodeId) => ({ id: `SUP-${nodeId}`, nodeId, type: 'anchor', restraint: { x: true, y: true, z: true } });
const straight = (L) => ({ nodes: Object.fromEntries([at('A', 0), at('B', L)]), segments: [seg('S1', 'A', 'B', L)], supports: [anchor('A'), anchor('B')] });
const near = (actual, expected, rel, label) => assert.ok(Math.abs(actual - expected) <= rel * Math.abs(expected), `${label}: ${actual} vs ${expected}`);

test('hand case: restrained growth pushes each anchor with E·A·alpha·deltaT', () => {
  const r = solveNozzleFrameLoads(straight(6000), { params });
  assert.equal(r.status, 'CALCULATED');
  near(r.anchors.A.heat.F_N.X, -E * A * EPS, 1e-9, 'A is pushed in −X');
  near(r.anchors.B.heat.F_N.X, E * A * EPS, 1e-9, 'B is pushed in +X');
  assert.ok(Math.abs(r.anchors.A.heat.F_N.X / 4.4482216152605 - r.anchors.A.heat.F_lbf.X) < 1e-6, 'lbf');
});

test('hand case: an anchor moved sideways by Δ takes 12EIΔ/L³ and 6EIΔ/L² (guided cantilever)', () => {
  const L = 6000, D = 25.4;
  const r = solveNozzleFrameLoads(straight(L), { params: { ...params, deltaT_F: 0 }, movements_in: { B: { y: 1 } } });
  near(r.anchors.B.heat.F_N.Y, -12 * E * I * D / L ** 3, 1e-9, 'the pipe pulls B back');
  near(r.anchors.A.heat.F_N.Y, 12 * E * I * D / L ** 3, 1e-9, 'and pulls A along');
  near(r.anchors.B.heat.M_Nm.Z, 6 * E * I * D / L ** 2 / 1000, 1e-9, 'end moment at B');
  near(r.anchors.A.heat.M_Nm.Z, 6 * E * I * D / L ** 2 / 1000, 1e-9, 'end moment at A');
});

/** In-plane L-bend A(0,0)–B(L1,0)–C(L1,L2), both ends anchored, heated: unit-load method. */
function flexibilityLBend(L1, L2) {
  // Release C; redundants R = [Fx, Fy, Mz] on the pipe at C. For a point P, the part P..C gives
  // m = Mz + (Cx − Px)·Fy − (Cy − Py)·Fx and axial n = F·t.
  const legs = [{ p: (s) => [s, 0], t: [1, 0], L: L1 }, { p: (s) => [L1, s], t: [0, 1], L: L2 }];
  const unit = (P, t) => [[-(L2 - P[1]), t[0]], [L1 - P[0], t[1]], [1, 0]]; // [m, n] per unit R_i
  const f = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const leg of legs) {
    for (const [s, w] of [[0, 1], [leg.L / 2, 4], [leg.L, 1]]) { // Simpson: exact for these quadratics
      const u = unit(leg.p(s), leg.t);
      for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) f[i][j] += (w * leg.L / 6) * (u[i][0] * u[j][0] / (E * I) + u[i][1] * u[j][1] / (E * A));
    }
  }
  const free = [EPS * L1, EPS * L2, 0]; // C's movement if released
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D = det(f);
  return [0, 1, 2].map((k) => -det(f.map((row, i) => row.map((v, j) => (j === k ? free[i] : v)))) / D); // Cramer: f·R = −free
}

test('independent: a heated L-bend matches the flexibility (unit-load) method within 0.5%', () => {
  const L1 = 6000, L2 = 3000;
  const model = { nodes: Object.fromEntries([at('A', 0), at('B', L1), at('C', L1, L2)]), segments: [seg('S1', 'A', 'B', L1), seg('S2', 'B', 'C', L2)], supports: [anchor('A'), anchor('C')] };
  const [Fx, Fy, Mz] = flexibilityLBend(L1, L2);
  const c = solveNozzleFrameLoads(model, { params }).anchors.C.heat;
  near(c.F_N.X, -Fx, 0.005, 'Fx at C');
  near(c.F_N.Y, -Fy, 0.005, 'Fy at C');
  near(c.M_Nm.Z, -Mz / 1000, 0.005, 'Mz at C');
  assert.ok(Math.abs(c.F_N.Z) < 1e-6 && Math.abs(c.M_Nm.X) < 1e-6 && Math.abs(c.M_Nm.Y) < 1e-6, 'nothing out of plane');
});

test('operating = heat + weight: the difference is the weight case of Frame (PCD)', () => {
  const L1 = 6000, L2 = 3000;
  const model = { nodes: Object.fromEntries([at('A', 0), at('B', L1), at('C', L1, L2)]), segments: [seg('S1', 'A', 'B', L1), seg('S2', 'B', 'C', L2)], supports: [anchor('A'), anchor('C')] };
  const r = solveNozzleFrameLoads(model, { params });
  const weight = solvePcdFrameSupportLoads(model);
  for (const row of weight.supportReactions) {
    const { operating, heat } = r.anchors[row.nodeId];
    near(heat.F_N.Z - operating.F_N.Z, row.reactionComponents.fz_N, 1e-6, `${row.nodeId} vertical`);
    near(heat.M_Nm.X - operating.M_Nm.X, row.reactionComponents.mx_Nm, 1e-6, `${row.nodeId} Mx`);
  }
});

test('missing inputs give no loads and say why', () => {
  assert.match(solveNozzleFrameLoads(straight(6000), { params: { ...params, E_psi: null } }).message, /E, the expansion rate/);
  const noSize = straight(6000);
  noSize.segments[0].pipe = { od_mm: null, wall_mm: null };
  const r = solveNozzleFrameLoads(noSize, { params });
  assert.equal(r.status, 'UNDEFINED');
  assert.match(r.message, /no pipe size/);
});
