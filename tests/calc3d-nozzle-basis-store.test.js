// Nozzle load bases through the 3D Calc store, including the shared PCD default and legacy bases.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { useAppStore } from '../src/store/appStore.js';
import { loadMockModel } from '../src/3d-analysis/mockModels.js';
import { lastNozzleRun } from '../src/3d-analysis/store/runAnalysis.js';
import { runTaskInline } from '../src/3d-analysis/run/tasks.js';
import { buildCalc3DProject, parseCalc3DProject } from '../src/3d-analysis/project/calc3DProject.js';

const store = () => useAnalysisStore.getState();
const published = () => useAppStore.getState().activeReportContext.result;

function lBendWithNozzle() {
  loadMockModel(store(), 'l-bend');
  store().setCalcMethod('PER_LEG');
  store().setNozzleLoadBasis('METHOD');
  store().setAnchorNozzle('C', { vesselOD_in: 96, vesselThk_in: 0.75 });
}

test('Beam-element FEA is the default workflow; Calc method keeps the per-leg loads', () => {
  assert.equal(store().calcMethod, 'CODE_PCD');
  assert.equal(store().supportLoadMethod, 'LOAD_CASES_PCD');
  assert.equal(store().nozzleLoadBasis, 'LOAD_CASES_PCD');
  assert.equal(store().flangeCheck.basis, 'LOAD_CASES_PCD');
  lBendWithNozzle();
  assert.equal(store().nozzleLoadBasis, 'METHOD');
  assert.equal(store().nozzleChecks[0].loads.basis, 'PER_LEG');
});

test('selecting Beam-element FEA restores the solver family in one revision', () => {
  lBendWithNozzle();
  store().setSupportLoadMethod('THREE_MOMENT');
  store().setFlangeCheck({ basis: 'FRAME_PCD', F_M: 2 });
  const revision = store().analysisRevision;
  store().useBeamElementFEA();
  assert.equal(store().analysisRevision, revision + 1);
  assert.equal(store().calcMethod, 'CODE_PCD');
  assert.equal(store().supportLoadMethod, 'LOAD_CASES_PCD');
  assert.equal(store().nozzleLoadBasis, 'LOAD_CASES_PCD');
  assert.equal(store().flangeCheck.basis, 'LOAD_CASES_PCD');
  assert.equal(store().flangeCheck.F_M, 2);
});

test('Frame (PCD): running first, then the operating loads from the worker task', async () => {
  lBendWithNozzle();
  store().setNozzleLoadBasis('FRAME_PCD');
  assert.equal(store().nozzleChecks, null, 'no check is shown while the frame runs');
  assert.ok(store().solverDiagnostics.some((d) => d.code === 'NOZZLE_LOADS_RUNNING'));

  await lastNozzleRun();
  const [check] = store().nozzleChecks;
  assert.equal(check.loads.basis, 'FRAME_PCD_OPERATING');
  const { model } = useAppStore.getState().activeReportContext.input;
  const frame = await runTaskInline('pcd-nozzle-frame-loads', { model, options: { verticalAxis: store().verticalAxis, weightDefaults: store().weightDefaults, params: store().params, movements_in: {} } });
  assert.deepEqual(check.loads.signed.F_N, frame.anchors.C.operating.F_N);
  assert.ok(['PASS', 'FAIL'].includes(check.status));
  assert.deepEqual(published().nozzleChecks, store().nozzleChecks, 'the report context gets the landed checks');
  assert.ok(!store().solverDiagnostics.some((d) => d.code === 'NOZZLE_LOADS_RUNNING'));
});

test('an edit during the frame run: the older nozzle result never lands', async () => {
  lBendWithNozzle();
  store().setNozzleLoadBasis('FRAME_PCD');
  store().setNozzleLoadBasis('METHOD');
  await lastNozzleRun();
  assert.equal(store().nozzleChecks[0].loads.basis, 'PER_LEG');
});

test('Save/Open keeps the basis; an unknown one opens on the default with a note', () => {
  lBendWithNozzle();
  store().setNozzleLoadBasis('FRAME_PCD');
  const saved = buildCalc3DProject(store());
  assert.equal(saved.settings.nozzleLoadBasis, 'FRAME_PCD');
  const reopened = parseCalc3DProject(JSON.stringify(saved));
  assert.equal(reopened.settings.nozzleLoadBasis, 'FRAME_PCD');
  saved.settings.nozzleLoadBasis = 'FUTURE_BASIS';
  const other = parseCalc3DProject(JSON.stringify(saved));
  assert.equal(other.settings.nozzleLoadBasis, 'FRAME_PCD');
  assert.ok(other.notes.some((n) => /FUTURE_BASIS/.test(n)));
});
