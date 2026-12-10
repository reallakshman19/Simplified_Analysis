import test from 'node:test';
import assert from 'node:assert/strict';
import { solveSupportLoads, SUPPORT_LOAD_METHODS } from '../src/3d-analysis/solvers/supportLoadMethods.js';
import { compareSupportLoadMethods } from '../src/3d-analysis/solvers/supportLoadCompare.js';
import { segmentMass } from '../src/3d-analysis/solvers/segmentMass.js';
import { loadSample, compareSample } from '../src/benchmarking/samples/sampleRegistry.js';

// 6" Sch 40 CS pipe, empty, bare: metal weight only (same fixtures as the three-moment test).
const pipe = { od_mm: 168.3, wall_mm: 7.11, materialDensity_kg_m3: 7850 };
const node = (id, x, y, z) => [id, { id, point: { x_mm: x, y_mm: y, z_mm: z } }];
const seg = (id, startNode, endNode, length_mm, extra = {}) => ({ id, type: 'PIPE', startNode, endNode, length_mm, pipe, contents: { fluidDensity_kg_m3: 0 }, insulation: { thickness_mm: 0 }, ...extra });
const rest = (nodeId, restraint = { x: true, y: true, z: true }) => ({ id: `SUP-${nodeId}`, nodeId, type: 'support', restraint });
const W = (length_mm) => segmentMass(seg('w', 'a', 'b', length_mm)).knownWeight_N;
const reaction = (result, nodeId) => result.supportReactions.find((r) => r.nodeId === nodeId);
const near = (actual, expected, label, tol = 0.01) => assert.ok(Math.abs(actual - expected) < tol, `${label}: ${actual} vs ${expected}`);
const line = (supports, segments = [seg('S1', 'A', 'B', 6000), seg('S2', 'B', 'C', 6000)]) => ({
  nodes: Object.fromEntries([node('A', 0, 0, 0), node('B', 6000, 0, 0), node('C', 12000, 0, 0)]), segments, supports,
});

test('frame stays beside equal share, three-moment, (from S3) Frame (PCD) and (from S6a) Load cases (PCD)', () => {
  assert.deepEqual(SUPPORT_LOAD_METHODS.map((m) => m.id), ['EQUAL_SHARE', 'THREE_MOMENT', 'FRAME_PCD', 'LOAD_CASES_PCD', 'FLEX_PCD', 'FRAME']);
});

test('hand check: frame on two equal spans gives 3/8, 10/8, 3/8 of one span weight', () => {
  const w = W(6000);
  const r = solveSupportLoads(line([rest('A'), rest('B'), rest('C')]), { method: 'FRAME' });
  near(reaction(r, 'A').reaction_N, 0.375 * w, 'A'); near(reaction(r, 'B').reaction_N, 1.25 * w, 'B'); near(reaction(r, 'C').reaction_N, 0.375 * w, 'C');
  near(r.summary.imbalance_N, 0, 'balance');
  assert.equal(r.methodId, 'SL-F-SPATIAL-FRAME-WEIGHT');
  assert.equal(r.frame.softRotationSprings, true, 'a straight line on pins needs the soft torsion spring');
  assert.ok(r.assumptions.some((a) => /soft rotation spring/u.test(a)), 'the spring is stated');
});

test('a side guide (free in z) takes no weight and is marked not vertical', () => {
  const r = solveSupportLoads(line([rest('A'), rest('B', { x: false, y: true, z: false }), rest('C')]), { method: 'FRAME' });
  assert.equal(reaction(r, 'B').reaction_N, 0);
  assert.equal(reaction(r, 'B').notVertical, true);
  near(reaction(r, 'A').reaction_N, W(6000), 'A takes one span'); near(reaction(r, 'C').reaction_N, W(6000), 'C takes one span');
});

test('a support that would pull down is flagged, not released (three-moment releases it)', () => {
  // 6 m span carrying 6 kN, then a 1 m span carrying nothing: C must pull down to hold the beam.
  const heavy = { component: { componentWeight_kg: 6000 / 9.80665, weightIncludesBody: true } };
  const light = { component: { componentWeight_kg: 0, weightIncludesBody: true } };
  const model = { ...line([rest('A'), rest('B'), rest('C')], [seg('S1', 'A', 'B', 6000, heavy), seg('S2', 'B', 'C', 1000, light)]) };
  model.nodes.C.point.x_mm = 7000;
  const frame = solveSupportLoads(model, { method: 'FRAME' });
  assert.equal(reaction(frame, 'C').pullsDown, true);
  assert.ok(reaction(frame, 'C').reaction_N < 0);
  assert.ok(frame.diagnostics.some((d) => d.code === 'SUPPORT_LOAD_FRAME_PULLS_DOWN'));
  near(frame.summary.imbalance_N, 0, 'frame balance');
  const three = solveSupportLoads(model, { method: 'THREE_MOMENT' });
  assert.equal(reaction(three, 'C').released, true);
});

test('no pipe size: the frame is not built and says why', () => {
  const r = solveSupportLoads(line([rest('A'), rest('C')], [seg('S1', 'A', 'B', 6000, { pipe: {} }), seg('S2', 'B', 'C', 6000)]), { method: 'FRAME' });
  assert.ok(r.diagnostics.some((d) => d.code === 'SUPPORT_LOAD_FRAME_SECTION_MISSING'));
  assert.equal(r.summary.totalReaction_N, null);
});

test('compare table: equal share 33 % high at the ends and 20 % low in the middle; three-moment matches the frame', () => {
  const c = compareSupportLoadMethods(line([rest('A'), rest('B'), rest('C')]));
  const row = (id) => c.rows.find((r) => r.nodeId === id);
  near(row('A').equalShareVsFrame_pct, 33.33, 'A equal', 0.02); near(row('B').equalShareVsFrame_pct, -20, 'B equal', 0.02);
  for (const id of ['A', 'B', 'C']) { near(row(id).threeMomentVsFrame_pct, 0, `${id} three-moment`, 0.02); assert.equal(row(id).threeMomentOutside, false); }
  assert.equal(c.outside.equalShare, 3);
  assert.equal(c.outside.threeMoment, 0);
});

test('BM-16 sample: the shared LOADCALC hand case, 2,250 / 7,500 / 2,250 N', () => {
  const x = loadSample('BM-16');
  const r = compareSample('BM-16', x.geometry, x.settings);
  assert.equal(r.passed, r.total, JSON.stringify(r.rows.filter((row) => !row.passed)));
  assert.equal(r.total, 9);
});
