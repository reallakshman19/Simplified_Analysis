// Step S3: Frame (PCD) through the 3D Calc store. It runs in the background (inline under
// Node): "running" rows first, then its result; a newer edit means an older result never lands.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { useAppStore } from '../src/store/appStore.js';
import { loadMockModel } from '../src/3d-analysis/mockModels.js';
import { lastBackgroundRun } from '../src/3d-analysis/store/runAnalysis.js';
import { runTaskInline } from '../src/3d-analysis/run/tasks.js';
import { solveSupportLoads } from '../src/3d-analysis/solvers/supportLoadMethods.js';
import { findMethod, resolveMethod } from '../src/3d-analysis/methods/registry.js';

const store = () => useAnalysisStore.getState();
const published = () => useAppStore.getState().activeReportContext.result;
// The same options the store solves with (weight defaults included).
const optionsOf = (method) => ({ method, verticalAxis: store().verticalAxis, weightDefaults: store().weightDefaults });

test('Frame (PCD) is the Solver; Simplified\'s own frame stays as an Advanced cross-check', () => {
  assert.equal(findMethod('supportLoad', 'FRAME_PCD').group, 'Solver');
  assert.equal(findMethod('supportLoad', 'FRAME_PCD').runMode, 'background');
  assert.equal(findMethod('supportLoad', 'FRAME').group, 'Advanced');
  assert.equal(findMethod('supportLoad', 'FRAME').runMode, 'instant');
  assert.deepEqual(resolveMethod('supportLoad', 'FRAME_PCD'), { id: 'FRAME_PCD', note: null }, 'a saved project opens on it');
});

test('the store shows running rows, then the PCD result', async () => {
  loadMockModel(store(), 'l-bend');
  store().setSupportLoadMethod('FRAME_PCD');
  const running = published().supportLoads;
  assert.equal(running.pending, true);
  assert.ok(running.supportReactions.every((r) => r.reaction_N === null), 'no load is shown before the solve ends');
  assert.equal(store().backgroundRun.status, 'running');

  await lastBackgroundRun();
  const done = published().supportLoads;
  const model = useAppStore.getState().activeReportContext.input.model;
  assert.equal(store().backgroundRun.status, 'done');
  assert.equal(done.methodId, 'SL-F-PCD-SPATIAL-FRAME-WEIGHT');
  const direct = await runTaskInline('pcd-frame-support-loads', { model, options: optionsOf('FRAME_PCD') });
  assert.deepEqual(done.supportReactions, direct.supportReactions);
  assert.ok(done.supportReactions.every((r) => Number.isFinite(r.reaction_N)));
  assert.ok(published().report, 'the report is built again with the result');
});

test('every mock model: PCD equals Simplified\'s frame (consistency, not independent)', async () => {
  for (const id of ['l-bend', 'z-shape', 'u-loop', '3d-route', 'bm01']) {
    loadMockModel(store(), id);
    store().setSupportLoadMethod('FRAME_PCD');
    await lastBackgroundRun();
    const model = useAppStore.getState().activeReportContext.input.model;
    const pcd = published().supportLoads, own = solveSupportLoads(model, optionsOf('FRAME'));
    assert.equal(pcd.supportReactions.length, own.supportReactions.length, id);
    for (const [i, row] of pcd.supportReactions.entries()) {
      const other = own.supportReactions[i].reaction_N;
      assert.ok(row.reaction_N === other || Math.abs(row.reaction_N - other) <= 1e-3 * Math.max(1, Math.abs(other)), `${id} ${row.supportId}: ${row.reaction_N} vs ${other}`);
    }
  }
});

test('an edit during the run: the older result never lands', async () => {
  loadMockModel(store(), 'l-bend');
  store().setSupportLoadMethod('FRAME_PCD');
  const firstRun = lastBackgroundRun();
  store().setSupportLoadMethod('THREE_MOMENT');
  await firstRun;
  await lastBackgroundRun();
  assert.equal(published().supportLoads.methodId !== 'SL-F-PCD-SPATIAL-FRAME-WEIGHT', true, 'three-moment stays published');
  assert.equal(store().backgroundRun, null);
});
