import test from 'node:test';
import assert from 'node:assert/strict';
import { solveSupportLoads, SUPPORT_LOAD_METHODS } from '../src/3d-analysis/solvers/supportLoadMethods.js';
import { segmentMass } from '../src/3d-analysis/solvers/segmentMass.js';

// 6" Sch 40 CS pipe, empty, bare: metal weight only.
const pipe = { od_mm: 168.3, wall_mm: 7.11, materialDensity_kg_m3: 7850 };
const node = (id, x, y, z) => [id, { id, point: { x_mm: x, y_mm: y, z_mm: z } }];
const seg = (id, startNode, endNode, length_mm) => ({ id, type: 'PIPE', startNode, endNode, length_mm, pipe, contents: { fluidDensity_kg_m3: 0 }, insulation: { thickness_mm: 0 } });
const rest = (nodeId, type = 'support') => ({ id: `SUP-${nodeId}`, nodeId, type, restraint: { x: true, y: true, z: true } });
const W = (length_mm) => segmentMass(seg('w', 'a', 'b', length_mm)).knownWeight_N;
const reaction = (result, nodeId) => result.supportReactions.find((r) => r.nodeId === nodeId).reaction_N;
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 0.01, `${label}: ${actual} vs ${expected}`);

const twoSpans = {
  nodes: Object.fromEntries([node('A', 0, 0, 0), node('B', 6000, 0, 0), node('C', 12000, 0, 0)]),
  segments: [seg('S1', 'A', 'B', 6000), seg('S2', 'B', 'C', 6000)],
  supports: [rest('A'), rest('B'), rest('C')],
};

test('hand check: two equal spans give 3/8, 10/8, 3/8 of one span weight', () => {
  const w = W(6000); // 169.6 kg × 9.80665 = 1,663 N per 6 m span
  assert.ok(Math.abs(w - 1663.4) < 1, `span weight ${w}`);
  const r = solveSupportLoads(twoSpans, { method: 'THREE_MOMENT' });
  near(reaction(r, 'A'), 0.375 * w, 'A'); near(reaction(r, 'B'), 1.25 * w, 'B'); near(reaction(r, 'C'), 0.375 * w, 'C');
  near(r.summary.imbalance_N, 0, 'balance');
  assert.equal(r.routes.length, 1);
  assert.equal(r.methodId, 'SL-E-THREE-MOMENT-CONTINUOUS-SPAN');
});

test('equal share is kept as its own method and unchanged: 1/2, 1, 1/2', () => {
  const w = W(6000);
  const r = solveSupportLoads(twoSpans, { method: 'EQUAL_SHARE' });
  near(reaction(r, 'A'), 0.5 * w, 'A'); near(reaction(r, 'B'), w, 'B'); near(reaction(r, 'C'), 0.5 * w, 'C');
  assert.equal(r.methodId, 'SL-E-SIMPLE-END-SUPPORT-WEIGHT-SHARE');
  assert.deepEqual(SUPPORT_LOAD_METHODS.map((m) => m.id).slice(0, 2), ['EQUAL_SHARE', 'THREE_MOMENT']);
});

test('equal share: a support free in the vertical takes none, as in the other methods', () => {
  const w = W(6000), side = (nodeId, type = 'guide', up = 'z') => ({ id: `SUP-${nodeId}`, nodeId, type, restraint: { x: false, y: true, z: true, [up]: false } });
  const line = (supports, names = ['A', 'B', 'C', 'D']) => ({
    nodes: Object.fromEntries(names.map((id, i) => node(id, i * 6000, 0, 0))),
    segments: names.slice(1).map((id, i) => seg(`S${i + 1}`, names[i], id, 6000)), supports,
  });
  const solve = (model, verticalAxis = 'Z') => solveSupportLoads(model, { method: 'EQUAL_SHARE', verticalAxis });
  const loads = (r) => r.supportReactions.map((x) => x.reaction_N / w);
  const close = (r, expected) => loads(r).forEach((v, i) => assert.ok(Math.abs(v - expected[i]) < 1e-4, `${loads(r)} vs ${expected}`));

  // Rest, side guide, rest: each 6 m pipe goes whole to its own rest.
  const one = solve(line([rest('A'), side('B'), rest('C')], ['A', 'B', 'C']));
  close(one, [1, 0, 1]);
  assert.deepEqual(one.supportReactions.map((x) => x.notVertical), [false, true, false]);
  // The middle pipe ends on two line stops: it is shared by the rests at both ends, and that is said.
  const two = solve(line([rest('A'), side('B', 'support'), side('C', 'support'), rest('D')]));
  close(two, [1.5, 0, 0, 1.5]); near(two.summary.imbalance_N, 0, 'balance');
  assert.ok(two.diagnostics.some((d) => d.code === 'SUPPORT_LOAD_CONNECTED_SHARE' && d.data.segmentId === 'S2'));
  // "Vertical" is the model's own: the same supports with Y up.
  close(solve(line([rest('A'), side('B', 'guide', 'y'), rest('C')], ['A', 'B', 'C']), 'Y'), [1, 0, 1]);
  close(solve(line([rest('A'), side('B', 'guide', 'y'), rest('C')], ['A', 'B', 'C']), 'Z'), [0.5, 1, 0.5]);
  // Nothing holds the vertical: no support is given the weight, and the result says so.
  const none = solve(line([side('A'), side('B')], ['A', 'B']));
  close(none, [0, 0]); near(none.summary.imbalance_N, w, 'all of it is unallocated');
  assert.ok(none.diagnostics.some((d) => d.code === 'SUPPORT_LOAD_SEGMENT_HAS_NO_SUPPORT_NODE'));
});

test('a riser adds no span length: its weight lands where it meets the horizontal pipe', () => {
  const model = {
    nodes: Object.fromEntries([node('A', 0, 0, 0), node('B', 6000, 0, 0), node('C', 6000, 0, 3000), node('D', 12000, 0, 3000)]),
    segments: [seg('H1', 'A', 'B', 6000), seg('V', 'B', 'C', 3000), seg('H2', 'C', 'D', 6000)],
    supports: [rest('A'), rest('D')],
  };
  const r = solveSupportLoads(model, { method: 'THREE_MOMENT' });
  // Simple 12 m plan span, riser weight at mid-span: each end takes half of everything.
  const total = 2 * W(6000) + W(3000);
  near(reaction(r, 'A'), total / 2, 'A'); near(reaction(r, 'D'), total / 2, 'D');
  assert.equal(r.routes[0].planLength_mm, 12000);
});

test('a tee: the branch end reaction is carried by the header at the tee', () => {
  const model = {
    nodes: Object.fromEntries([node('A', 0, 0, 0), node('J', 6000, 0, 0), node('B', 12000, 0, 0), node('C', 6000, 4000, 0)]),
    segments: [seg('H1', 'A', 'J', 6000), seg('H2', 'J', 'B', 6000), seg('BR', 'J', 'C', 4000)],
    supports: [rest('A'), rest('B'), rest('C')],
  };
  const r = solveSupportLoads(model, { method: 'THREE_MOMENT' });
  const wh = 2 * W(6000), wb = W(4000);
  // Branch: tee end and C each take wb/2; header: 12 m span, wh uniform + wb/2 at mid-span.
  near(reaction(r, 'C'), wb / 2, 'C'); near(reaction(r, 'A'), wh / 2 + wb / 4, 'A'); near(reaction(r, 'B'), wh / 2 + wb / 4, 'B');
  near(r.summary.imbalance_N, 0, 'balance');
  assert.equal(r.routes.length, 2);
  assert.deepEqual(r.routes.find((x) => x.branchEnds.length).branchEnds.map((b) => b.nodeId), ['J']);
});

test('the vertical axis is an input: the same two spans in a Y-up model give the same loads', () => {
  const yUp = { ...twoSpans, nodes: Object.fromEntries([node('A', 0, 0, 0), node('B', 0, 0, 6000), node('C', 0, 0, 12000)]) };
  const r = solveSupportLoads(yUp, { method: 'THREE_MOMENT', verticalAxis: 'Y' });
  near(reaction(r, 'B'), 1.25 * W(6000), 'B');
  assert.match(r.assumptions.join(' '), /Vertical axis is Y/u);
});

test('missing weights stay unresolved; known parts and the reason are shown', () => {
  const model = { ...twoSpans, segments: twoSpans.segments.map((s) => ({ ...s, contents: { fluidDensity_kg_m3: null } })) };
  const r = solveSupportLoads(model, { method: 'THREE_MOMENT' });
  assert.equal(reaction(r, 'B'), null);
  assert.ok(r.supportReactions.find((s) => s.nodeId === 'B').knownReaction_N > 0);
  assert.ok(r.diagnostics.some((d) => d.code === 'SUPPORT_LOAD_MASS_UNRESOLVED'));
  assert.throws(() => solveSupportLoads(twoSpans, { method: 'NOPE' }), /Unknown support-load method/u);
});

test('a side guide (free in Z) takes no weight and is marked not vertical; the span runs past it', () => {
  const w = W(6000);
  const guide = { id: 'SUP-B', nodeId: 'B', type: 'guide', restraint: { x: false, y: true, z: false } };
  const r = solveSupportLoads({ ...twoSpans, supports: [rest('A'), guide, rest('C')] }, { method: 'THREE_MOMENT' });
  near(reaction(r, 'B'), 0, 'guide'); near(reaction(r, 'A'), w, 'A'); near(reaction(r, 'C'), w, 'C');
  assert.equal(r.supportReactions.find((s) => s.nodeId === 'B').notVertical, true);
  assert.equal(r.supportReactions.find((s) => s.nodeId === 'A').notVertical, false);
});
