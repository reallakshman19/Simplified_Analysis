// Step S3b of docs/PLAN_3D_ONE_TAB_2026-12-10.md: node movements from the frame, and the
// deflected shape drawn from them. Independent checks: closed-form cantilever cases.
import test from 'node:test';
import assert from 'node:assert/strict';
import { solvePcdFrameSupportLoads } from '../src/3d-analysis/solvers/pcdFrameSupportLoads.js';
import { solveFrameSupportLoads } from '../src/3d-analysis/solvers/frameSupportLoads.js';
import { deflectedPoints, autoScale, largestMovement } from '../src/3d-analysis/view/deflectedShape.js';

const OD = 168.3, WALL = 7.11, E = 203000, L = 6000;
const I = (Math.PI / 64) * (OD ** 4 - (OD - 2 * WALL) ** 4);
const pipe = { od_mm: OD, wall_mm: WALL, materialDensity_kg_m3: 7850 };
const at = (id, x, y = 0, z = 0) => [id, { id, point: { x_mm: x, y_mm: y, z_mm: z } }];
const seg = (id, a, b) => ({ id, type: 'PIPE', startNode: a, endNode: b, length_mm: L, pipe, contents: { fluidDensity_kg_m3: 0 }, insulation: { thickness_mm: 0 } });
const XYZ = { x: true, y: true, z: true, rx: false, ry: false, rz: false };
const cantilever = () => ({ nodes: Object.fromEntries([at('A', 0), at('B', L)]), segments: [seg('S1', 'A', 'B')], supports: [{ id: 'SUP-A', nodeId: 'A', type: 'anchor', restraint: XYZ }] });
const near = (actual, expected, rel, label) => assert.ok(Math.abs(actual - expected) <= rel * Math.abs(expected), `${label}: ${actual} vs ${expected}`);

test('hand case: a cantilever under its own weight sags wL⁴/8EI and turns wL³/6EI at the tip', () => {
  for (const [name, solve] of [['PCD', solvePcdFrameSupportLoads], ['Simplified', solveFrameSupportLoads]]) {
    const r = solve(cantilever());
    const w = r.segmentLoads[0].totalWeight_N / L; // N/mm
    const tip = r.frame.nodeDisplacements.B, root = r.frame.nodeDisplacements.A;
    assert.equal(r.frame.modulusMPa, E);
    near(tip.dz_mm, -(w * L ** 4) / (8 * E * I), 0.005, `${name} tip sag`);
    near(tip.ry_rad, (w * L ** 3) / (6 * E * I), 0.005, `${name} tip rotation (right hand: +ry turns +x down)`);
    assert.ok([tip.dx_mm, tip.dy_mm, tip.rx_rad, tip.rz_rad].every((v) => Math.abs(v) < 1e-9), `${name}: no other movement`);
    assert.ok(Object.values(root).every((v) => Math.abs(v) < 1e-9), `${name}: the anchor does not move`);
  }
});

test('the drawn cubic is exact for a tip-loaded cantilever: 5/16 of the tip sag at mid-span', () => {
  const k = 1e-9; // P/EI, 1/mm²
  const tip = { dz_mm: -k * L ** 3 / 3, ry_rad: k * L ** 2 / 2 };
  const points = deflectedPoints([0, 0, 0], [L, 0, 0], {}, tip, 1, 4);
  const exact = (x) => -k * x * x * (3 * L - x) / 6;
  points.forEach((p, i) => {
    near(p[0], (i * L) / 4, 1e-12, `x at ${i}/4`);
    if (i) near(p[2], exact((i * L) / 4), 1e-9, `sag at ${i}/4`);
  });
  near(points[2][2] / tip.dz_mm, 5 / 16, 1e-9, 'mid-span ratio');
});

test('along the pipe the movement is straight; a factor scales only the movement', () => {
  const points = deflectedPoints([0, 0, 0], [0, 1000, 0], { dy_mm: 1 }, { dy_mm: 3 }, 10, 2);
  assert.deepEqual(points.map((p) => p[1]), [10, 520, 1030]);
  assert.deepEqual(deflectedPoints([5, 5, 5], [5, 5, 5], { dx_mm: 2 }, {}, 3), [[11, 5, 5]], 'a zero-length part moves as a point');
});

test('auto scale: the largest movement shows as about 10% of the model, rounded down', () => {
  const positions = [[0, 0, 0], [6000, 0, 0], [6000, 3000, 0]];
  assert.equal(largestMovement({ B: { dx_mm: 3, dz_mm: -4 } }), 5);
  assert.equal(autoScale(positions, { B: { dz_mm: -4.49 } }), 100, '0.1 × 6000 / 4.49 = 133.6 → 100');
  assert.equal(autoScale(positions, { B: { dz_mm: -1900 } }), 1, 'never below true size');
  assert.equal(autoScale(positions, {}), 0, 'nothing moves: nothing drawn');
});
