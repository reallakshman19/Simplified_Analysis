import assert from 'node:assert/strict';
import test from 'node:test';
import { PCD_UPSTREAM, runPcdSolver } from '../src/core/pcd/pcdApi.js';
import { buildS302BenchmarkInputs, runS302Benchmark } from '../src/3d-analysis/benchmarks/s302Benchmark.js';
import { runTaskInline } from '../src/3d-analysis/run/tasks.js';

test('S302 benchmark uses B31J pressure correction and reproduces the published reactions and sustained stresses', async () => {
  const result = await runTaskInline('pcd-s302-benchmark');
  assert.equal(result.pcdCommit, PCD_UPSTREAM.commit);
  assert.equal(result.elbowFactors.length, 4);
  assert.ok(result.elbowFactors.every((f) => f.method === 'B31J2017_UNFLANGED_90' && f.pressureCorrected));
  assert.deepEqual(result.contact, { asInstalled: 'NORMAL', condition2: 'NORMAL', operating: 'OPEN', condition3: 'REMOVED' });
  assert.deepEqual(result.releasedFromOpe, ['50']);
  assert.ok(result.liftOff_mm > 0);
  assert.ok(Math.abs(result.condition3_at50.reaction_kN) < 0.001);
  assert.equal(result.sustainedExceeded, true);
  assert.equal(result.checks.length, 21);
  // Local regression thresholds for the published, rounded S302 references.
  for (const check of result.checks) {
    const tolerance = Math.max(0.001, 0.02 * Math.abs(check.expected));
    assert.ok(Math.abs(check.difference) < tolerance, `${check.label}: ${check.actual} vs ${check.expected}`);
  }
});

test('S302 hot SUS retains a support when OPE does not lift off', () => {
  const inputs = buildS302BenchmarkInputs();
  inputs.loaded.options.params.deltaT_F = 0;
  const result = runS302Benchmark({ inputs });
  assert.equal(result.contact.operating, 'NORMAL');
  assert.deepEqual(result.retainedFromOpe, ['50']);
  assert.deepEqual(result.releasedFromOpe, []);
  assert.equal(result.contact.condition3, 'NORMAL');
  assert.equal(result.sustainedExceeded, false);
  assert.ok(result.condition3_at50.reaction_kN > 26 && result.condition3_at50.reaction_kN < 27);
  assert.ok(Math.abs(result.condition3_at50.stressMPa - result.condition2_at50.stressMPa) < 1e-9);
});

test('S302 does not derive a sustained state from unconverged OPE contact', () => {
  const casesAttempted = [];
  const solve = (solverId, input) => {
    casesAttempted.push(...input.cases.map(({ id }) => id));
    const run = runPcdSolver(solverId, input);
    run.results.cases.OPE.frame.results.contactConverged = false;
    return run;
  };
  assert.throws(() => runS302Benchmark({ solve }), /OPE contact did not converge/);
  assert.deepEqual(casesAttempted, ['OPE']);
});
