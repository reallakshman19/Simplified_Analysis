import assert from 'node:assert/strict';
import test from 'node:test';
import { PCD_UPSTREAM } from '../src/core/pcd/pcdApi.js';
import { runTaskInline } from '../src/3d-analysis/run/tasks.js';

test('S301 compares the operating, sustained and expansion results at the published stations', async () => {
  const result = await runTaskInline('pcd-s301-benchmark');
  assert.equal(result.pcdCommit, PCD_UPSTREAM.commit);
  assert.equal(result.checks.length, 47);
  assert.equal(result.sustained.label, 'SUS 20');
  assert.equal(result.expansion.label, 'EXP 40 mid');
  assert.ok(result.sustained.actual < result.sustained.allowableMPa);
  assert.ok(result.expansion.actual < result.expansion.allowableMPa);
  // Regression bands for this published comparison. Movements in S301.5.1 are rounded to whole mm.
  for (const check of result.checks) {
    const tolerance = check.units === 'mm' ? (check.expected === 0 ? 1e-6 : 0.7)
      : Math.abs(check.expected) * (check.label.startsWith('SUS') ? 0.05 : 0.02);
    assert.ok(Math.abs(check.difference) < tolerance, `${check.label}: ${check.actual} vs ${check.expected}`);
  }
});
