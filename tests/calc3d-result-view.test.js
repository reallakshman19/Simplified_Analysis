// The results drawer's load case and code category survive Save/Open (owner, 2026-12-17).
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCalc3DProject, parseCalc3DProject, readResultView } from '../src/3d-analysis/project/calc3DProject.js';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { useViewOptions } from '../src/3d-analysis/view/viewOptions.js';

const model = {
  nodes: { A: { pos: [0, 0, 0], type: 'anchor', supportType: 'anchor', restraint: {} }, B: { pos: [3000, 0, 0], type: 'anchor', supportType: 'anchor', restraint: {} } },
  segments: [{ id: 'S1', startNode: 'A', endNode: 'B', compType: 'PIPE', type: 'PIPE', od_mm: 168.3, wall_mm: 7.11, od_in: 168.3 / 25.4, wt_in: 7.11 / 25.4, length_mm: 3000 }],
};

test('the result view round-trips through the project file', () => {
  const file = buildCalc3DProject({ ...model, resultView: { resultCase: 'SUS', stressCategory: 'SUS' } });
  assert.deepEqual(file.resultView, { resultCase: 'SUS', stressCategory: 'SUS' });
  assert.deepEqual(parseCalc3DProject(JSON.parse(JSON.stringify(file))).resultView, { resultCase: 'SUS', stressCategory: 'SUS' });
});

test('no view, or a bad one, leaves the field out and opens on the defaults', () => {
  assert.equal('resultView' in buildCalc3DProject(model), false);
  assert.equal('resultView' in buildCalc3DProject({ ...model, resultView: { resultCase: null, stressCategory: null } }), false);
  assert.equal(readResultView({ resultCase: '<script>', stressCategory: 42 }), null);
  assert.deepEqual(readResultView({ resultCase: 'OPE', stressCategory: 'x'.repeat(33) }), { resultCase: 'OPE', stressCategory: null });
  assert.equal(parseCalc3DProject(buildCalc3DProject(model)).resultView, null);
});

test('opening a project restores its view; a project without one resets it', (t) => {
  const before = useAnalysisStore.getState(), view = useViewOptions.getState();
  t.after(() => { useAnalysisStore.setState(before); useViewOptions.setState(view); });
  const open = (file) => useAnalysisStore.getState().loadCalc3DProject(parseCalc3DProject(JSON.parse(JSON.stringify(file))));
  assert.equal(open(buildCalc3DProject({ ...model, resultView: { resultCase: 'SUS', stressCategory: 'SUS' } })), true);
  assert.equal(useViewOptions.getState().resultCase, 'SUS');
  assert.equal(useViewOptions.getState().stressCategory, 'SUS');
  assert.equal(open(buildCalc3DProject(model)), true);
  assert.equal(useViewOptions.getState().resultCase, null);
  assert.equal(useViewOptions.getState().stressCategory, null);
});
