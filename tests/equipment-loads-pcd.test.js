/**
 * equipmentLoads.js is a shim over PCD (plan step S8): one copy of the nozzle and flange formulas.
 * Hand cases are worked out in the comments; guards and extra fields keep Simplified's contract.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as pcd from '../src/core/pcd/pcdApi.js';
import {
  nozzleAxes, translateWrench, toNozzleLoads, fromFrameReaction, combineWrenches,
  vendorInteraction, mistShell, flangeScreen, radialMomentInteraction,
} from '../src/core/solvers/equipment/equipmentLoads.js';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} vs ${b}`);

test('the wrench algebra is PCD itself, not a copy', () => {
  assert.equal(nozzleAxes, pcd.nozzleAxes);
  assert.equal(translateWrench, pcd.translateWrench);
  assert.equal(toNozzleLoads, pcd.toNozzleLoads);
});

test('hand cases: wrench shift, MIST and the Koves flange screen', () => {
  // 100 N along z at x = 1000 mm, moved to the origin: M = r x F = (1000,0,0) x (0,0,100) = (0, -100000, 0).
  assert.deepEqual(translateWrench({ forceN: [0, 0, 100], momentNmm: [0, 0, 0], pointMm: [1000, 0, 0] }, [0, 0, 0]).momentNmm.map((v) => v + 0), [0, -100000, 0]);
  // K = (r T)^2 f / sqrt(R T) = (4 x 0.5)^2 x 20000 / sqrt(24) = 16329.93.
  // Stresses 3 r |F_r| = 12000, 1.5 |M_L| = 15000, 1.15 sqrt(r/10) |M_C| = 14546.48; ratio 41546.48 / (pi K) = 0.80984.
  const m = mistShell({ R: 48, T: 0.5, r: 4, f: 20000, F_r: 1000, M_l: 10000, M_c: 20000 });
  near(m.K, 16329.931618554521);
  near(m.interactionRatio, 0.8098413851010213);
  assert.equal(m.status, 'WITHIN');
  assert.deepEqual(m.coefficients, { radial: 3, longitudinal: 1.5, circumferential: 1.15, referenceRadiusIn: 10 });
  // EL = 16 hypot(30000, 40000) + 4 x 1000 x 10 = 840000; AC = pi G^3 ((P_R - P_D) + F_M P_R) = pi x 1000 x 900.
  const f = flangeScreen({ F_r: 1000, M_l: 30000, M_c: 40000, G: 10, P_D: 300, P_R: 600 });
  near(f.equivalentLoad, 840000);
  near(f.allowableCapacity, 2827433.3882308137);
  near(f.ratio, 0.29708922710487135);
  assert.deepEqual([f.F_M, f.axialCoefficient, f.momentCoefficient], [1, 4, 16]);
});

test('Simplified guards stay: calculated frame, restrained node, explicit factors', () => {
  const geometry = { nodes: [{ id: 'a', x: 0, y: 0, z: 0 }] };
  const reaction = [1, 2, 3, 4, 5, 6];
  assert.throws(() => fromFrameReaction({ status: 'PARTIAL', nodeResults: { a: { reaction, fixed: ['x'] } } }, geometry, 'a'), /unavailable/);
  assert.throws(() => fromFrameReaction({ status: 'CALCULATED', nodeResults: { a: { reaction, fixed: [] } } }, geometry, 'a'), /not a restrained/);
  const w = fromFrameReaction({ status: 'CALCULATED', nodeResults: { a: { reaction, fixed: ['x'] } } }, geometry, 'a');
  assert.deepEqual([...w.forceN, ...w.momentNmm], [-1, -2, -3, -4, -5, -6]);
  assert.throws(() => combineWrenches([{ wrench: w }], [0, 0, 0]), /Invalid load factor/);
  assert.throws(() => combineWrenches([], [0, 0, 0]), /empty/);
  assert.deepEqual(combineWrenches([{ wrench: w, factor: 2 }], [0, 0, 0]).forceN, [-2, -4, -6]);
});

test('vendor limits keep the note; the radial-moment sum stays local', () => {
  const v = vendorInteraction({ F_r: -500, M_l: 2000 }, { F_r: { negative: 1000 }, M_l: 4000 }, 'linear');
  near(v.ratio, 1);
  assert.equal(v.status, 'PARTIAL');
  assert.match(v.note, /no vendor acceptance/);
  near(radialMomentInteraction({ radial: -300, moment: 500, radialAllowable: 1000, momentAllowable: 1000 }), 0.8);
});
