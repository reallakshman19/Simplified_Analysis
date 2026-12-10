// Step S3 of docs/PLAN_3D_ONE_TAB_2026-12-10.md: Frame (PCD) as a 3D Calc support-load method.
// Independent checks: closed-form hand cases and the BM-02 oracle (its own solver).
// PCD vs Simplified's own frame is consistency only (both come from the same frame family).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { solvePcdFrameSupportLoads, PCD_FRAME_ENGINE } from '../src/3d-analysis/solvers/pcdFrameSupportLoads.js';
import { solveFrameSupportLoads } from '../src/3d-analysis/solvers/frameSupportLoads.js';
import { runPcdSolver } from '../src/core/pcd/pcdApi.js';
import { independentSpatial } from '../benchmarks/samples/BM-02/reference.mjs';

const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const pipe = { od_mm: 168.3, wall_mm: 7.11, materialDensity_kg_m3: 7850 };
const at = (id, x, y = 0, z = 0) => [id, { id, point: { x_mm: x, y_mm: y, z_mm: z } }];
const seg = (id, a, b, length_mm = 6000) => ({ id, type: 'PIPE', startNode: a, endNode: b, length_mm, pipe, contents: { fluidDensity_kg_m3: 0 }, insulation: { thickness_mm: 0 } });
const XYZ = { x: true, y: true, z: true, rx: false, ry: false, rz: false };
const support = (nodeId, type = 'support', restraint = XYZ) => ({ id: `SUP-${nodeId}`, nodeId, type, restraint });
const twoSpans = (up = 'z') => ({
  nodes: Object.fromEntries([at('A', 0), at('B', 6000), at('C', 12000)]),
  segments: [seg('S1', 'A', 'B'), seg('S2', 'B', 'C')],
  supports: ['A', 'B', 'C'].map((id) => support(id, 'support', { ...XYZ, [up]: true })),
});
const reactions = (r) => Object.fromEntries(r.supportReactions.map((s) => [s.nodeId, s.reaction_N]));

/** Wrap the PCD engine to see what it was given. */
function spy() {
  const seen = [];
  return { seen, engine: { ...PCD_FRAME_ENGINE, solve: (geometry, settings) => { seen.push({ geometry, settings }); return PCD_FRAME_ENGINE.solve(geometry, settings); } } };
}

test('hand case: two equal spans give 3/8, 10/8, 3/8 of wL', () => {
  const r = solvePcdFrameSupportLoads(twoSpans());
  const wL = r.segmentLoads[0].totalWeight_N;
  const loads = reactions(r);
  assert.ok(Math.abs(loads.A - 3 / 8 * wL) < 1e-3 && Math.abs(loads.C - 3 / 8 * wL) < 1e-3, JSON.stringify(loads));
  assert.ok(Math.abs(loads.B - 10 / 8 * wL) < 1e-3);
  assert.equal(r.methodId, 'SL-F-PCD-SPATIAL-FRAME-WEIGHT');
  assert.ok(Math.abs(r.summary.imbalance_N) <= 0.01, 'reactions carry the whole weight');
});

test('hand case: an anchored cantilever carries wL and wL²/2 at the anchor (all six parts)', () => {
  const model = { nodes: Object.fromEntries([at('A', 0), at('B', 6000)]), segments: [seg('S1', 'A', 'B')], supports: [support('A', 'anchor', XYZ)] };
  const r = solvePcdFrameSupportLoads(model);
  const wL = r.segmentLoads[0].totalWeight_N, c = r.supportReactions[0].reactionComponents;
  assert.ok(Math.abs(c.fz_N - wL) < 1e-3, 'the anchor holds rotation even with rx/ry/rz unticked');
  assert.ok(Math.abs(Math.abs(c.my_Nm) - wL * 6 / 2) < 0.01, /* wL is rounded to 0.001 N */ `moment ${c.my_Nm} vs ${wL * 3}`);
  assert.ok(Math.abs(c.fx_N) < 1e-6 && Math.abs(c.fy_N) < 1e-6 && Math.abs(c.mx_Nm) < 1e-6 && Math.abs(c.mz_Nm) < 1e-6);
});

test('trap guards: what PCD is given', () => {
  const { seen, engine } = spy();
  const model = twoSpans('y');
  model.supports[0] = support('A', 'anchor', XYZ);
  const r = solveFrameSupportLoads(model, { verticalAxis: 'Y', engine });
  const { geometry, settings } = seen[0];
  assert.deepEqual(geometry.nodes.find((n) => n.id === 'A').meta.sketcherSupport.restraint, { x: true, y: true, z: true, rx: true, ry: true, rz: true }, 'an anchor holds all six directions');
  assert.ok(geometry.segments.every((s) => s.type === 'PIPE' && s.meta.massKg > 0), 'every segment is a straight pipe with its own mass (no density trap)');
  assert.equal(settings.modulusMPa, 203000);
  assert.equal(settings.thermalStrain, 0);
  assert.equal(settings.thermalEnabled, false, 'weight case only: no °F temperatures reach PCD');
  assert.deepEqual(settings.accelerationMmS2, [0, -9806.65, 0], 'gravity follows the vertical axis');
  assert.ok(r.supportReactions.every((s) => s.reaction_N > 0));
});

test('a model that would spin about its own axis gets the soft springs, as Simplified\'s frame', () => {
  const r = solvePcdFrameSupportLoads(twoSpans());
  assert.equal(r.frame.softRotationSprings, true);
  assert.ok(!r.diagnostics.some((d) => d.code === 'SUPPORT_LOAD_FRAME_MECHANISM'), 'the springs carry almost nothing');
});

test('consistency: PCD equals Simplified\'s own frame on the hand models (not independent)', () => {
  for (const model of [twoSpans(), twoSpans('y')]) {
    const axis = model.supports[0].restraint.y && !model.supports[0].restraint.z ? 'Y' : 'Z';
    const pcd = solvePcdFrameSupportLoads(model, { verticalAxis: axis }), own = solveFrameSupportLoads(model, { verticalAxis: axis });
    for (const [i, row] of pcd.supportReactions.entries()) assert.ok(Math.abs(row.reaction_N - own.supportReactions[i].reaction_N) < 1e-6, row.supportId);
  }
});

// BM-02: 40 nodes, 39 segments, thermal, movement, loads, springs; reference.mjs has its own solver.
const bm02 = () => ({ model: json('../benchmarks/samples/BM-02/model.json'), settings: json('../benchmarks/samples/BM-02/settings.json') });
const E = 28300000 * 0.006894757293168;
function bm02Compare(model, settings) {
  const oracle = independentSpatial(structuredClone(model), structuredClone(settings));
  const run = runPcdSolver('spatial-frame-3d', { geometry: structuredClone(model), settings: { ...structuredClone(settings), modulusMPa: E, shearModulusMPa: E / 2.6, thermalStrain: 1.59 / 1200, thermalEnabled: true } });
  const rows = Object.entries(oracle).filter(([key, v]) => key.includes('.reaction.') && Math.abs(v) > 1e-9).map(([key, expected]) => {
    const [, id, , i] = key.split('.');
    const actual = run.results.nodeResults[id].reaction[Number(i)];
    return { key, expected, actual, pct: 100 * Math.abs(actual - expected) / Math.abs(expected) };
  });
  return { run, oracle, rows };
}

test('BM-02 oracle: with straight reducers PCD is within 0.5% on every reaction', () => {
  const { model, settings } = bm02();
  for (const s of model.segments) if (s.type === 'REDUCER') { s.type = 'PIPE'; delete s.meta.outletOdMm; delete s.meta.outletWallMm; }
  const { run, oracle, rows } = bm02Compare(model, settings);
  assert.equal(run.status, 'CALCULATED');
  assert.ok(rows.length >= 30, `${rows.length} reactions compared`);
  const worst = rows.reduce((a, b) => (b.pct > a.pct ? b : a));
  assert.ok(worst.pct <= 0.5, `${worst.key}: ${worst.actual} vs ${worst.expected}`);
  assert.ok(Math.abs(run.results.totalMassKg - oracle.totalMassKg) < 1e-6);
});

test('BM-02 oracle as given: only the reducer taper differs (PCD integrates it; the oracle averages the ends)', () => {
  const { model, settings } = bm02();
  const { run, oracle, rows } = bm02Compare(model, settings);
  const over = rows.filter((r) => r.pct > 0.5).map((r) => r.key).sort();
  assert.deepEqual(over, ['node.N00.reaction.3', 'node.N07.reaction.1'], 'the two known reducer-taper rows');
  assert.ok(rows.every((r) => r.pct <= 2.5), 'and those stay within 2.5%');
  assert.ok(Math.abs(run.results.totalMassKg - oracle.totalMassKg) / oracle.totalMassKg < 1e-4);
});
