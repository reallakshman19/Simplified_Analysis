// 3D Calc expansion rules, side by side: TOTAL_RUN (original, the solver default)
// and ANCHOR_NET (net growth between anchors, shared by L³/I; 3D Calc's default).
import test from 'node:test';
import assert from 'node:assert/strict';
import { solveGC3D } from '../src/solvers/3d/solveGC3D.js';
import { solveByTopologyRouterSync } from '../src/core/solvers/routing/solveByTopologyRouter.js';
import { canonicalToGC3D } from '../src/core/geometry/adapters/canonicalToGC3D.js';
import { loadBM01 } from '../src/benchmarking/samples/bm01.js';

const E = 27600000;
const alpha = 6.5e-6;
const deltaT = 280;
const OD = 6.625;
const params = (expansionRule) => ({ deltaT_F: deltaT, E_psi: E, alpha_in_in_F: alpha, Sc_psi: 20000, Sh_psi: 20000, f: 1.0, ...(expansionRule ? { expansionRule } : {}) });
const pipe = (id, startNode, endNode, axis, length_in) => ({ id, startNode, endNode, axis, length_in, od_in: OD, wt_in: 0.28, compType: 'PIPE' });
// Guided-cantilever stress for movement d over leg L: Sb = 3·E·D·d / L².
const sb = (d, L) => 3 * E * OD * d / L ** 2;
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) <= 1e-6 * Math.max(1, Math.abs(expected)), `${label}: ${actual} vs ${expected}`);
const legsOf = (result) => Object.fromEntries(result.results.legResults.map((leg) => [leg.legId, leg]));

// Z-shape: anchor A, 216 in +X, 240 in +Y, 168 in +X, anchor D.
const zShape = (rule) => ({
  nodes: { A: { type: 'anchor', pos: [0, 0, 0] }, B: { type: 'elbow', pos: [216, 0, 0] }, C: { type: 'elbow', pos: [216, 240, 0] }, D: { type: 'anchor', pos: [384, 240, 0] } },
  segments: [pipe('X1', 'A', 'B', 'X', 216), pipe('Y1', 'B', 'C', 'Y', 240), pipe('X2', 'C', 'D', 'X', 168)],
  params: params(rule),
});

test('net between anchors, Z-shape: the offset takes the X growth; the X legs share the Y growth by L³', () => {
  const legs = legsOf(solveGC3D(zShape('ANCHOR_NET')));
  const dX = alpha * 384 * deltaT;
  const dY = alpha * 240 * deltaT;
  const share = (L) => dY * L ** 3 / (216 ** 3 + 168 ** 3);
  near(legs.Y1.Sb_psi, sb(dX, 240), 'Y1');
  near(legs.X1.Sb_psi, sb(share(216), 216), 'X1');
  near(legs.X2.Sb_psi, sb(share(168), 168), 'X2');
});

test('the solver default is still the total-run rule', () => {
  const plain = legsOf(solveGC3D(zShape()));
  const total = legsOf(solveGC3D(zShape('TOTAL_RUN')));
  for (const id of ['X1', 'Y1', 'X2']) assert.equal(plain[id].Sb_psi, total[id].Sb_psi, id);
  // Total run: each X leg takes the whole Y growth (240 in).
  near(total.X2.Sb_psi, sb(alpha * 240 * deltaT, 168), 'X2 total run');
});

test('net between anchors, U-loop: opposite loop legs cancel, so the runs take no Y movement', () => {
  const nodes = {
    A: { type: 'anchor', pos: [0, 0, 0] }, B: { pos: [100, 0, 0] }, C: { pos: [100, 50, 0] },
    D: { pos: [140, 50, 0] }, F: { pos: [140, 0, 0] }, G: { type: 'anchor', pos: [240, 0, 0] },
  };
  const segments = [pipe('R1', 'A', 'B', 'X', 100), pipe('U1', 'B', 'C', 'Y', 50), pipe('T1', 'C', 'D', 'X', 40), pipe('U2', 'D', 'F', 'Y', 50), pipe('R2', 'F', 'G', 'X', 100)];
  const net = legsOf(solveGC3D({ nodes, segments, params: params('ANCHOR_NET') }));
  const total = legsOf(solveGC3D({ nodes, segments, params: params('TOTAL_RUN') }));
  for (const id of ['R1', 'T1', 'R2']) {
    assert.equal(net[id].Sb_psi, 0, `${id} net`);
    assert.ok(total[id].Sb_psi > 0, `${id} total`);
  }
  // The two equal loop legs share the 240 in X growth.
  near(net.U1.Sb_psi, sb(alpha * 240 * deltaT / 2, 50), 'U1');
  near(net.U2.Sb_psi, net.U1.Sb_psi, 'U2');
});

test('without two anchors or node positions, the net rule falls back to total run with a warning', () => {
  const total = legsOf(solveGC3D(zShape('TOTAL_RUN')));
  const one = zShape('ANCHOR_NET');
  one.nodes.D = { ...one.nodes.D, type: 'elbow' };
  const r1 = solveGC3D(one);
  assert.notEqual(r1.status, 'NOT_QUALIFIED');
  assert.ok(r1.diagnostics.some((d) => d.code === 'GC3D_NET_RULE_NEEDS_TWO_ANCHORS' && d.severity === 'WARNING'));
  for (const id of ['X1', 'Y1', 'X2']) assert.equal(legsOf(r1)[id].Sb_psi, total[id].Sb_psi, id);
  const noPos = zShape('ANCHOR_NET');
  for (const node of Object.values(noPos.nodes)) delete node.pos;
  const r2 = solveGC3D(noPos);
  assert.ok(r2.diagnostics.some((d) => d.code === 'GC3D_NET_RULE_NEEDS_POSITIONS' && d.severity === 'WARNING'));
  for (const id of ['X1', 'Y1', 'X2']) assert.equal(legsOf(r2)[id].Sb_psi, total[id].Sb_psi, id);
});

test('net between anchors: a free-end leg gets no movement and a warning', () => {
  const model = zShape('ANCHOR_NET');
  // A free leg past anchor D, ending in the air.
  model.nodes.E = { pos: [384, 240, 120] };
  model.segments.push(pipe('Z1', 'D', 'E', 'Z', 120));
  const result = solveGC3D(model);
  assert.equal(legsOf(result).Z1.Sb_psi, 0);
  assert.ok(result.diagnostics.some((d) => d.code === 'GC3D_LEG_NOT_BETWEEN_ANCHORS'));
});

test('BM-01: three anchor-to-anchor paths; net growth lowers every node stress', () => {
  const base = { deltaT_F: 380, E_psi: 27000000, alpha_in_in_F: 6.72e-6, Sc_psi: 20000, Sh_psi: 19400, f: 1 };
  const { nodes, segments, fittingData } = canonicalToGC3D(loadBM01(), { params: base, includeSIF: true });
  const run = (expansionRule) => solveByTopologyRouterSync({ nodes, segments, params: { ...base, expansionRule }, fittingData, includeSIF: true });
  const net = run('ANCHOR_NET');
  const total = run('TOTAL_RUN');
  const trace = net.formulaTrace.find((f) => /between anchors/u.test(f.name));
  assert.equal(trace.values.paths.length, 3);
  const totalByNode = Object.fromEntries(total.results.nodeResults.map((n) => [n.nodeId, n.SE_psi]));
  for (const n of net.results.nodeResults) assert.ok(n.SE_psi <= totalByNode[n.nodeId] + 1e-6, `${n.nodeId} ${n.SE_psi} > ${totalByNode[n.nodeId]}`);
  // The 118 in offset 190-200 is the only leg across the 708.7 in X run from anchor 100 to 220.
  const dX = 6.72e-6 * 708.66 * 380;
  const offset = net.results.legResults.find((leg) => leg.legId === 'BM01-S10');
  assert.ok(Math.abs(offset.Sb_psi - 3 * 27000000 * 6.625 * dX / 118.11 ** 2) / offset.Sb_psi < 0.002, `${offset.Sb_psi}`);
});
