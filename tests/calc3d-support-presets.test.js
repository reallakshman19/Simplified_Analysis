// Step S4a of docs/PLAN_3D_ONE_TAB_2026-12-10.md: support presets and the support editor.
// A flag the user set wins; a missing flag takes the type's preset (a rest holds vertical only,
// a guide vertical and across the pipe). Hand checks: propped cantilever 3EIΔ/L³, guided 12EIΔ/L³,
// free axial growth past a guide, and the load a spring takes at the end of a cantilever.
import test from 'node:test';
import assert from 'node:assert/strict';
import { presetRestraint, resolveRestraint, extraHeld, supportKind } from '../src/3d-analysis/model/supportPresets.js';
import { applySupportEdit } from '../src/3d-analysis/store/supportEdits.js';
import { build3DSimplifiedModelContract } from '../src/3d-analysis/model/3dSimplifiedModelContract.js';
import { useAnalysisStore } from '../src/3d-analysis/AnalysisStore.js';
import { useAppStore } from '../src/store/appStore.js';
import { buildCalc3DProject, parseCalc3DProject } from '../src/3d-analysis/project/calc3DProject.js';
import { solveNozzleFrameLoads } from '../src/3d-analysis/solvers/nozzleFrameLoads.js';
import { solveFrameSupportLoads } from '../src/3d-analysis/solvers/frameSupportLoads.js';
import { solvePcdFrameSupportLoads } from '../src/3d-analysis/solvers/pcdFrameSupportLoads.js';

const held = (r) => Object.keys(r).filter((k) => r[k]).join(' ');
const store = () => useAnalysisStore.getState();
const model = () => useAppStore.getState().activeReportContext.input.model;
const near = (actual, expected, rel, label) => assert.ok(Math.abs(actual - expected) <= rel * Math.abs(expected), `${label}: ${actual} vs ${expected}`);

const OD = 168.3, WALL = 7.11, ID = OD - 2 * WALL, L = 6000;
const A = (Math.PI / 4) * (OD ** 2 - ID ** 2), I = (Math.PI / 64) * (OD ** 4 - ID ** 4);
const params = { E_psi: 27e6, alpha_in_in_F: 6.72e-6, deltaT_F: 380 };
const E = 27e6 * 0.006894757293168, EPS = 6.72e-6 * 380;
const props = { pipe: { od_mm: OD, wall_mm: WALL, nps: '6', schedule: '40' }, material: 'A106-B', materialDensity_kg_m3: 7850, fluidDensity_kg_m3: 0 };
/** Anchor A, one 6 m pipe along X, node B with the given support. */
function cantilever(b) {
  store().importFromSketcher({ A: { pos: [0, 0, 0], type: 'anchor' }, B: { pos: [L, 0, 0], type: 'free', ...b } }, [{ id: 'S1', startNode: 'A', endNode: 'B', properties: props }]);
}

test('presets: anchor all six, rest vertical, guide vertical and across the pipe, riser guide both horizontals', () => {
  assert.equal(held(presetRestraint('anchor')), 'x y z rx ry rz');
  assert.equal(held(presetRestraint('rest')), 'z');
  assert.equal(held(presetRestraint('support', { verticalAxis: 'Y' })), 'y', "the Sketcher's 'support' is a rest");
  assert.equal(held(presetRestraint('guide', { pipeAxes: ['x'] })), 'y z');
  assert.equal(held(presetRestraint('guide', { verticalAxis: 'Y', pipeAxes: ['z'] })), 'x y');
  assert.equal(held(presetRestraint('guide', { pipeAxes: ['z'] })), 'x y', 'riser: no vertical hold');
  assert.equal(held(presetRestraint('spring')), 'z');
  assert.equal(supportKind('elbow'), null);
  assert.equal(held(resolveRestraint('rest', { x: true, z: 'false' })), 'x', 'set flags win, text flags read');
  assert.deepEqual(extraHeld('rest', resolveRestraint('rest', { x: true, y: true })), ['x', 'y']);
  assert.deepEqual(extraHeld('anchor', resolveRestraint('anchor', {})), []);
});

test('contract: a missing flag takes the preset (BM-01 support 160 was pinned in X and Y)', () => {
  const nodes = { A: { pos: [0, 0, 0], type: 'support', restraint: { z: true } }, B: { pos: [L, 0, 0], type: 'guide' }, C: { pos: [L, 0, 3000], type: 'guide' } };
  const m = build3DSimplifiedModelContract({ nodes, segments: [{ id: 'S1', startNode: 'A', endNode: 'B' }, { id: 'S2', startNode: 'B', endNode: 'C' }] });
  const by = Object.fromEntries(m.supports.map((s) => [s.nodeId, s]));
  assert.equal(held(by.A.restraint), 'z');
  assert.equal(held(by.B.restraint), 'y z', 'X and Z pipes meet at B: across both is Y, plus vertical');
  assert.equal(held(build3DSimplifiedModelContract({ nodes: { C: nodes.C, B: { pos: [L, 0, 0] } }, segments: [{ id: 'S2', startNode: 'B', endNode: 'C' }] }).supports[0].restraint), 'x y', 'guide on a riser');
});

test('editor edits: type goes back to its preset, elbows keep their type, bad numbers are ignored', () => {
  const anchor = { pos: [0, 0, 0], type: 'anchor', restraint: { x: true }, nozzle: { vesselOD_in: 96 }, imposedMovement_in: { x: 1 } };
  const rest = applySupportEdit(anchor, { type: 'rest' });
  assert.equal(rest.type, 'rest');
  assert.deepEqual(rest.restraint, {});
  assert.equal(rest.nozzle, undefined, 'a nozzle needs an anchor');
  const elbow = applySupportEdit({ pos: [0, 0, 0], type: 'elbow' }, { type: 'guide' });
  assert.equal(elbow.type, 'elbow');
  assert.equal(elbow.supportType, 'guide');
  const ticked = applySupportEdit(rest, { restraint: { x: true } });
  assert.deepEqual(ticked.restraint, { x: true });
  assert.deepEqual(applySupportEdit(ticked, { restraint: null }).restraint, {});
  assert.equal(applySupportEdit(rest, { spring_N_per_mm: -5 }).spring_N_per_mm, undefined);
  assert.equal(applySupportEdit(rest, { gap_mm: '3' }).gap_mm, 3);
  assert.equal(applySupportEdit({ type: 'free' }, { type: '' }).type, 'free');
});

test('Save and Open keep the support type, set flags, spring, gap and friction', () => {
  cantilever({});
  store().setNodeSupport('B', { type: 'spring' });
  store().setNodeSupport('B', { restraint: { y: true }, spring_N_per_mm: 50, gap_mm: 2, frictionFactor: 0.3 });
  const before = store().nodes.B;
  const parsed = parseCalc3DProject(JSON.stringify(buildCalc3DProject(store())));
  store().loadCalc3DProject(parsed);
  const after = store().nodes.B;
  for (const key of ['type', 'supportType', 'spring_N_per_mm', 'gap_mm', 'frictionFactor']) assert.equal(after[key], before[key], key);
  assert.deepEqual(after.restraint, { y: true });
  const sup = model().supports.find((s) => s.nodeId === 'B');
  assert.equal(held(sup.restraint), 'y z');
  assert.equal(sup.spring_N_per_mm, 50);
});

test('hand case: heat grows freely past a guide; ticking X in the editor gives E·A·alpha·deltaT', () => {
  cantilever({});
  store().setNodeSupport('B', { type: 'guide' });
  const free = solveNozzleFrameLoads(model(), { params });
  assert.equal(free.status, 'CALCULATED');
  assert.ok(Math.abs(free.anchors.A.heat.F_N.X) < 1e-6 * E * A * EPS, `axial ${free.anchors.A.heat.F_N.X}`);
  store().setNodeSupport('B', { restraint: { x: true } });
  near(-solveNozzleFrameLoads(model(), { params }).anchors.A.heat.F_N.X, E * A * EPS, 1e-9, 'pinned axially');
});

test('hand case: anchor moved sideways Δ against a guide: 3EIΔ/L³ (propped); with RZ ticked 12EIΔ/L³', () => {
  const D = 25.4, cold = { ...params, deltaT_F: 0 };
  cantilever({});
  store().setNodeSupport('B', { type: 'guide' });
  const propped = solveNozzleFrameLoads(model(), { params: cold, movements_in: { A: { y: 1 } } });
  near(Math.abs(propped.anchors.A.heat.F_N.Y), 3 * E * I * D / L ** 3, 1e-9, 'propped force');
  near(Math.abs(propped.anchors.A.heat.M_Nm.Z), 3 * E * I * D / L ** 2 / 1000, 1e-9, 'propped moment');
  store().setNodeSupport('B', { restraint: { rz: true } });
  const guided = solveNozzleFrameLoads(model(), { params: cold, movements_in: { A: { y: 1 } } });
  near(Math.abs(guided.anchors.A.heat.F_N.Y), 12 * E * I * D / L ** 3, 1e-9, 'guided force');
});

test('hand case: a spring at the free end takes (wL⁴/8EI)/(L³/3EI + 1/k), in both frame solvers', () => {
  const k = 50, Es = 203000; // the weight case runs at E = 203,000 MPa
  const w = (A * 1e-6) * 7850 * 9.80665 / 1000; // N/mm
  const R = (w * L ** 4 / (8 * Es * I)) / (L ** 3 / (3 * Es * I) + 1 / k);
  cantilever({});
  store().setNodeSupport('B', { type: 'spring', spring_N_per_mm: k });
  for (const [name, r] of [['Simplified', solveFrameSupportLoads(model())], ['PCD', solvePcdFrameSupportLoads(model())]]) {
    const by = Object.fromEntries(r.supportReactions.map((s) => [s.nodeId, s.knownReaction_N]));
    near(by.B, R, 1e-6, `${name} spring`);
    near(by.A + by.B, w * L, 1e-6, `${name} total = wL`);
  }
});
