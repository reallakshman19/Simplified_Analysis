// Step S1b of docs/PLAN_3D_ONE_TAB_2026-12-10.md: heavy 3D Calc tasks run off the main
// thread, can be cancelled, and an old run never replaces a newer one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runInWorker, createLatestRunner, isCancelled } from '../src/3d-analysis/run/runInWorker.js';
import { runTaskInline } from '../src/3d-analysis/run/tasks.js';
import { solveSupportLoads } from '../src/3d-analysis/solvers/supportLoadMethods.js';

const pipe = { od_mm: 168.3, wall_mm: 7.11, materialDensity_kg_m3: 7850 };
const node = (id, x) => [id, { id, point: { x_mm: x, y_mm: 0, z_mm: 0 } }];
const seg = (id, a, b) => ({ id, type: 'PIPE', startNode: a, endNode: b, length_mm: 6000, pipe, contents: { fluidDensity_kg_m3: 0 }, insulation: { thickness_mm: 0 } });
const XYZ = { x: true, y: true, z: true, rx: false, ry: false, rz: false };
const model = {
  nodes: Object.fromEntries([node('A', 0), node('B', 6000), node('C', 12000)]),
  segments: [seg('S1', 'A', 'B'), seg('S2', 'B', 'C')],
  supports: ['A', 'B', 'C'].map((id) => ({ id: `SUP-${id}`, nodeId: id, type: 'support', restraint: XYZ })),
};
const input = { model, options: { method: 'FRAME' } };

/** A stand-in Worker: runs the same task table, crossing data by structured clone. */
function fakeWorker({ delayMs = 0, fail = null } = {}) {
  const worker = {
    terminated: false, posted: 0, onmessage: null, onerror: null,
    terminate() { this.terminated = true; },
    postMessage(message) {
      this.posted += 1;
      const { id, task, input: data } = structuredClone(message);
      setTimeout(async () => {
        if (this.terminated) return;
        if (fail) { this.onerror?.({ message: fail }); return; }
        try { this.onmessage?.({ data: structuredClone({ id, result: await runTaskInline(task, data) }) }); }
        catch (error) { this.onmessage?.({ data: { id, error: error.message } }); }
      }, delayMs);
    },
  };
  return worker;
}

test('the worker path gives the same result as a direct solve (no numbers move)', async () => {
  let worker;
  const viaWorker = await runInWorker('support-loads', input, { workerFactory: () => (worker = fakeWorker()) });
  assert.deepEqual(viaWorker, solveSupportLoads(model, { method: 'FRAME' }));
  assert.equal(worker.terminated, true, 'the worker is closed after the run');
});

test('with no Worker (Node) the task runs inline from the same table', async () => {
  assert.equal(typeof Worker, 'undefined');
  assert.deepEqual(await runInWorker('support-loads', input), solveSupportLoads(model, { method: 'FRAME' }));
});

test('cancel before start, and cancel while running, both stop the run', async () => {
  const before = new AbortController();
  before.abort();
  await assert.rejects(runInWorker('support-loads', input, { signal: before.signal, workerFactory: fakeWorker }), isCancelled);

  let worker;
  const during = new AbortController();
  const run = runInWorker('support-loads', input, { signal: during.signal, workerFactory: () => (worker = fakeWorker({ delayMs: 50 })) });
  during.abort();
  await assert.rejects(run, isCancelled);
  assert.equal(worker.terminated, true, 'a cancelled worker is stopped');
});

test('a worker failure and an unknown task come back as plain errors', async () => {
  await assert.rejects(runInWorker('support-loads', input, { workerFactory: () => fakeWorker({ fail: 'out of memory' }) }), /out of memory/);
  await assert.rejects(runInWorker('no-such-task', input, { workerFactory: fakeWorker }), /Unknown 3D Calc task "no-such-task"/);
  await assert.rejects(runInWorker('no-such-task', input), /Unknown 3D Calc task/);
});

test('a worker that cannot start falls back to running inline', async () => {
  const result = await runInWorker('support-loads', input, { workerFactory: () => { throw new Error('blocked'); } });
  assert.deepEqual(result, solveSupportLoads(model, { method: 'FRAME' }));
});

test('the latest runner cancels the older run, so an old result never lands', async () => {
  const runner = createLatestRunner((task, data, options) => runInWorker(task, data, { ...options, workerFactory: () => fakeWorker({ delayMs: 30 }) }));
  const first = runner.start('support-loads', input);
  const second = runner.start('support-loads', { model, options: { method: 'EQUAL_SHARE' } });
  assert.equal(runner.running, true);
  await assert.rejects(first, isCancelled);
  const latest = await second;
  assert.deepEqual(latest, solveSupportLoads(model, { method: 'EQUAL_SHARE' }));
  assert.equal(runner.running, false);

  const third = runner.start('support-loads', input);
  runner.cancel();
  await assert.rejects(third, isCancelled);
});
