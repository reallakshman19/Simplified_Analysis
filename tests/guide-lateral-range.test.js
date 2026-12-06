import test from 'node:test';
import assert from 'node:assert/strict';
import { guideForceRange, GUIDE_FORCE_3EI, run2DScreeningSolver } from '../src/calc-extended/solver/run2DScreeningSolver.js';

// LOADCALC port step 5: the guide lateral force as a SCREENING range,
// 3EIΔ/L³ (lower) to 12EIΔ/L³ (upper), beside the single 3EI value (kept).
const near = (actual, expected, tol, label) => assert.ok(Math.abs(actual - expected) <= tol, `${label}: ${actual} vs ${expected}`);

test('hand check: 6" Sch 40, L = 6 m, Δ = 25 mm, E = 203 GPa, I = 1.171e-5 m⁴ → 825 N to 3,302 N', () => {
  const E = 203e9, I = 1.171e-5, delta = 0.025, L = 6;
  const threeEI = (3 * E * I * delta) / L ** 3;
  near(threeEI, 825, 1, '3EIΔ/L³');
  const range = guideForceRange({ force: threeEI, forceFormula: GUIDE_FORCE_3EI });
  near(range.forceLower, 825, 1, 'lower');
  near(range.forceUpper, 3302, 1, 'upper = 12EIΔ/L³');
  near(range.forceUpper, (12 * E * I * delta) / L ** 3, 1e-9, 'upper is the 12EI formula');
  assert.equal(range.forceRangeLabel, 'SCREENING');
});

test('a force from another method (no 3EI tag) gets no range', () => {
  assert.deepEqual(guideForceRange({ force: 500 }), { forceLower: null, forceUpper: null, forceRangeLabel: null });
});

test('2D Solver L- and Z-shape rows: the single force stays, the range is 1× to 4× it', () => {
  const inputs = { material: 'Carbon Steel', pipeSize: 6, schedule: '40', tInstall: 70, tOperate: 400 };
  for (const [shape, geometry] of [['L-Shape', { Vx: 20, Vy: 15 }], ['Z-Shape', { Vx1: 18, Vx2: 12, Vy: 24 }]]) {
    const r = run2DScreeningSolver({ shape, geometry, inputs });
    const rows = Object.entries(r.axes).filter(([, row]) => row.force !== 0);
    assert.ok(rows.length >= 2, `${shape}: rows with force`);
    for (const [axis, row] of rows) {
      assert.equal(row.forceLower, row.force, `${shape} ${axis} lower is the single value`);
      near(row.forceUpper, 4 * row.force, 1e-9, `${shape} ${axis} upper`);
      assert.equal(row.forceRangeLabel, 'SCREENING');
    }
  }
  // The existing pinned Z-shape single value is unchanged.
  const z = run2DScreeningSolver({ shape: 'Z-Shape', geometry: { Vx1: 18, Vx2: 12, Vy: 24 }, inputs });
  near(z.axes.Y.force, 116.00273010827334, 1e-6, 'Z-shape Y force unchanged');
});

test('U-loop: the loop method gives its own force, so its rows carry no 3EI range', () => {
  const r = run2DScreeningSolver({ shape: 'U-Loop', geometry: { L: 60, W: 15, H: 20 }, inputs: { material: 'Carbon Steel', pipeSize: 6, schedule: '40', tInstall: 70, tOperate: 300 } });
  assert.equal(r.simplified2D.methodId, 'SIMPLIFIED_2D_LOOP_OR_MULTI_LEG');
  assert.ok(Number.isFinite(r.simplified2D.results.stats.Ix));
  for (const row of Object.values(r.axes)) assert.equal(row.forceUpper, null);
});
