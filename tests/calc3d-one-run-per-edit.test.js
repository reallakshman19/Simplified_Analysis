// Step S1 of docs/PLAN_3D_ONE_TAB_2026-12-10.md: one run per edit, and one support-load solve
// per model and method, shared by the store, the model panel and the compare table.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { useAppStore } from '../src/store/appStore.js';
import { loadMockModel } from '../src/3d-analysis/mockModels.js';
import { build3DSimplifiedModelContract } from '../src/3d-analysis/model/3dSimplifiedModelContract.js';
import { solveSupportLoads } from '../src/3d-analysis/solvers/supportLoadMethods.js';
import { solveSupportLoadsCached, supportLoadSolveCount } from '../src/3d-analysis/solvers/supportLoadCache.js';
import { compareSupportLoadMethods } from '../src/3d-analysis/solvers/supportLoadCompare.js';

const store = () => useAnalysisStore.getState();
const revision = () => store().analysisRevision;

test('opening an old 3D Solver project runs once, not twice', () => {
  const before = revision();
  assert.equal(loadMockModel(store(), 'ps-3d-l'), true);
  assert.equal(revision() - before, 1);
  assert.ok(store().overallResult, 'the run still produced a result');
});

test('one edit runs once, and the frame is solved once for the store, the panel and the compare table', () => {
  loadMockModel(store(), 'l-bend');
  store().setSupportLoadMethod('FRAME');
  const runsBefore = revision(), solvesBefore = supportLoadSolveCount();
  store().setParams({ designTemp_F: 400 });
  assert.equal(revision() - runsBefore, 1, 'one run per edit');
  assert.equal(supportLoadSolveCount() - solvesBefore, 1, 'the store solved the frame once');

  // The model panel builds its own model object from the same state: no new solve.
  const { nodes, segments, fittingData, params, verticalAxis, weightDefaults } = store();
  const panelModel = build3DSimplifiedModelContract({ nodes, segments, fittingData, params, source: '3d-analysis-store' });
  const published = useAppStore.getState().activeReportContext.result.supportLoads;
  assert.deepEqual(solveSupportLoadsCached(panelModel, { method: 'FRAME', verticalAxis, weightDefaults }), published);
  assert.equal(supportLoadSolveCount() - solvesBefore, 1);

  // The compare table adds only the two methods not yet solved.
  compareSupportLoadMethods(panelModel, { verticalAxis, weightDefaults });
  assert.equal(supportLoadSolveCount() - solvesBefore, 3);
});

test('the shared result equals a fresh solve (no numbers move)', () => {
  loadMockModel(store(), 'z-shape');
  const model = useAppStore.getState().activeReportContext.input.model;
  const { verticalAxis, weightDefaults } = store();
  for (const method of ['EQUAL_SHARE', 'THREE_MOMENT', 'FRAME']) {
    assert.deepEqual(solveSupportLoadsCached(model, { method, verticalAxis, weightDefaults }), solveSupportLoads(model, { method, verticalAxis, weightDefaults }), method);
  }
});
