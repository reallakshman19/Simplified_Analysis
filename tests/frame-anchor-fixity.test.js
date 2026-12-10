import test from 'node:test';
import assert from 'node:assert/strict';
import { solveSupportLoads } from '../src/3d-analysis/solvers/supportLoadMethods.js';
import { segmentMass } from '../src/3d-analysis/solvers/segmentMass.js';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { useAppStore } from '../src/store/appStore.js';
import { MOCK_MODELS, loadMockModel } from '../src/3d-analysis/mockModels.js';

// 6" Sch 40 CS pipe, empty, bare: metal weight only.
const pipe = { od_mm: 168.3, wall_mm: 7.11, materialDensity_kg_m3: 7850 };
const node = (id, x, y, z) => [id, { id, point: { x_mm: x, y_mm: y, z_mm: z } }];
const seg = (id, startNode, endNode, length_mm) => ({ id, type: 'PIPE', startNode, endNode, length_mm, pipe, contents: { fluidDensity_kg_m3: 0 }, insulation: { thickness_mm: 0 } });
const XYZ = { x: true, y: true, z: true, rx: false, ry: false, rz: false }; // the Sketcher's default flags
const ALL = { x: true, y: true, z: true, rx: true, ry: true, rz: true };
const sup = (nodeId, type, restraint = XYZ) => ({ id: `SUP-${nodeId}`, nodeId, type, restraint });
const at = (r, nodeId) => r.supportReactions.find((s) => s.nodeId === nodeId).reaction_N;
const near = (actual, expected, label, tol = 0.01) => assert.ok(Math.abs(actual - expected) <= tol, `${label}: ${actual} vs ${expected}`);
const W = segmentMass(seg('w', 'a', 'b', 6000)).knownWeight_N; // 1,663 N for one 6 m span

test('hand check: propped cantilever (anchor + rest) gives 5/8 and 3/8 wL; the anchor is fixed with only x/y/z ticked', () => {
  const model = { nodes: Object.fromEntries([node('A', 0, 0, 0), node('B', 6000, 0, 0)]), segments: [seg('S1', 'A', 'B', 6000)], supports: [sup('A', 'anchor'), sup('B', 'support')] };
  const r = solveSupportLoads(model, { method: 'FRAME' });
  near(at(r, 'A'), 0.625 * W, 'anchor A'); near(at(r, 'B'), 0.375 * W, 'rest B');
  assert.equal(r.frame.softRotationSprings, false);
  assert.ok(!r.diagnostics.some((d) => d.code === 'SUPPORT_LOAD_FRAME_MECHANISM'));
});

test('an anchor gives the same loads whether or not rx/ry/rz are ticked', () => {
  const lBend = (restraint) => ({
    nodes: Object.fromEntries([node('A', 0, 0, 0), node('B', 6000, 0, 0), node('C', 6000, 3000, 0)]),
    segments: [seg('S1', 'A', 'B', 6000), seg('S2', 'B', 'C', 3000)], supports: [sup('A', 'anchor', restraint), sup('C', 'Anchor', restraint)],
  });
  const flags = solveSupportLoads(lBend(XYZ), { method: 'FRAME' }), full = solveSupportLoads(lBend(ALL), { method: 'FRAME' });
  for (const id of ['A', 'C']) near(at(flags, id), at(full, id), id, 1e-6);
  assert.equal(flags.frame.softRotationSprings, false);
});

test('every 3D Calc mock: frame loads balance the weight, with no free-spin warning', () => {
  const totals = {};
  for (const mock of MOCK_MODELS) {
    loadMockModel(useAnalysisStore.getState(), mock.id);
    const s = useAnalysisStore.getState(), model = useAppStore.getState().activeReportContext.input.model;
    const r = solveSupportLoads(model, { method: 'FRAME', verticalAxis: s.verticalAxis, weightDefaults: s.weightDefaults });
    assert.ok(Math.abs(r.summary.imbalance_N) < 0.01, `${mock.id} imbalance ${r.summary.imbalance_N}`);
    assert.ok(!r.diagnostics.some((d) => d.code === 'SUPPORT_LOAD_FRAME_MECHANISM'), `${mock.id} mechanism`);
    totals[mock.id] = r;
  }
  // Before/after pins (pinned anchors before this fix): L-bend 1,823 / 2,384 N.
  near(at(totals['l-bend'], 'A'), 1914.6, 'L-bend A', 1); near(at(totals['l-bend'], 'C'), 2291.9, 'L-bend C', 1);
});

test('a support set that lets the pipe spin is never shown out of balance', () => {
  loadMockModel(useAnalysisStore.getState(), 'ps-3d-ten-leg');
  const model = useAppStore.getState().activeReportContext.input.model;
  // Pins: X, Y and Z held, no rotation (anchors carry all six flags since S4a, so set them here).
  const pin = { x: true, y: true, z: true, rx: false, ry: false, rz: false };
  const pinned = { ...model, supports: model.supports.map((s) => ({ ...s, type: 'support', restraint: pin })) };
  const r = solveSupportLoads(pinned, { method: 'FRAME', weightDefaults: useAnalysisStore.getState().weightDefaults });
  if (r.summary.totalReaction_N === null) assert.ok(r.diagnostics.some((d) => d.code === 'SUPPORT_LOAD_FRAME_NOT_IN_BALANCE'));
  else {
    assert.ok(Math.abs(r.summary.imbalance_N) < 0.1, `imbalance ${r.summary.imbalance_N}`);
    assert.ok(r.diagnostics.some((d) => d.code === 'SUPPORT_LOAD_FRAME_MECHANISM'), 'the free spin is reported');
  }
});
