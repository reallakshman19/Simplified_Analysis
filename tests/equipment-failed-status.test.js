/**
 * Equipment check status (S8): a combination with any exceeded check is FAILED (PCD's rule), and
 * the project and the integrated result carry FAILED. Values do not move; only the status words.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadBM05, compareBM05 } from '../src/benchmarking/samples/bm05.js';
import { solveEngineeringProject } from '../src/core/solvers/solveEngineeringProject.js';

test('BM-05: the six combinations with an exceeded check are FAILED; the values still match', () => {
  const { geometry, project } = loadBM05();
  const c = compareBM05(geometry, project);
  assert.equal(c.passed, c.total);
  assert.equal(c.result.status, 'FAILED');
  const failed = Object.values(c.result.connections).flatMap((conn) => Object.values(conn.records)
    .filter((r) => r.status === 'FAILED').map((r) => `${conn.id}.${r.id}:${r.exceeded.join('+')}`));
  assert.deepEqual(failed.sort(), [
    'E1.UPSET:vendor', 'E1.VENDOR_CASE:vendor',
    'E2.OPERATING:vendor+flange+equivalentPressure', 'E2.UPSET:vendor+flange+equivalentPressure',
    'E2.VENDOR_CASE:vendor+flange+equivalentPressure', 'E3.VENDOR_CASE:vendor+shell+equivalentPressure',
  ]);
  // Hand check, E1 UPSET (SRSS): sqrt(0.24453^2 + 0.52005^2 + 0.05397^2 + 0.06111^2 + 0.21274^2 + 0.81956^2) = 1.0266.
  assert.ok(Math.abs(c.result.connections.E1.records.UPSET.vendor.ratio - 1.0266) < 1e-4);
  // Hand check, E3 VENDOR_CASE: P_D + (16 M_E + 4 F_E G) / (pi G^3) = 174.0 + 544135 / 506.02 = 1249.4 psi > 655 psi.
  assert.ok(Math.abs(c.result.connections.E3.records.VENDOR_CASE.flange.totalEquivalentPsi - 1249.36) < 0.01);
  for (const conn of Object.values(c.result.connections)) for (const r of Object.values(conn.records)) {
    if (r.status !== 'FAILED') assert.deepEqual(r.exceeded, []);
  }
});

test('the integrated engineering result is FAILED when the equipment check fails', () => {
  const { geometry, project } = loadBM05();
  const r = solveEngineeringProject({ geometry, equipment: project });
  assert.equal(r.equipment.status, 'FAILED');
  assert.equal(r.status, 'FAILED');
});
