// 3D Calc guided-cantilever screening bends each element over its whole straight
// leg. Before this, every flange, valve and split piece was its own leg, so a
// 4-inch flange on BM-01 read about 34 million psi.
import test from 'node:test';
import assert from 'node:assert/strict';
import { solveGC3D } from '../src/solvers/3d/solveGC3D.js';
import { groupStraightLegs } from '../src/core/solvers/gc3d/straightLegs.js';
import { solveByTopologyRouterSync } from '../src/core/solvers/routing/solveByTopologyRouter.js';
import { canonicalToGC3D } from '../src/core/geometry/adapters/canonicalToGC3D.js';
import { loadBM01 } from '../src/benchmarking/samples/bm01.js';

const params = { deltaT_F: 280, E_psi: 27600000, alpha_in_in_F: 6.5e-6, Sc_psi: 20000, Sh_psi: 20000, f: 1.0 };
const section = { od_in: 6.625, wt_in: 0.28 };
const piece = (id, startNode, endNode, axis, length_in, compType = 'PIPE') => ({ id, startNode, endNode, axis, length_in, compType, ...section });

// L-bend: 240 in along X from an anchor, then 120 in along Y to an anchor.
const plainL = {
  nodes: { A: { type: 'anchor' }, B: { type: 'elbow' }, C: { type: 'anchor' } },
  segments: [piece('X1', 'A', 'B', 'X', 240), piece('Y1', 'B', 'C', 'Y', 120)],
  params,
};
// The same L with the X leg split into pipe, flange, valve, flange and pipe.
const splitL = {
  nodes: { A: { type: 'anchor' }, F1: {}, V1: {}, V2: {}, F2: {}, B: { type: 'elbow' }, C: { type: 'anchor' } },
  segments: [
    piece('X1', 'A', 'F1', 'X', 100), piece('FL1', 'F1', 'V1', 'X', 4, 'FLANGE'), piece('VA1', 'V1', 'V2', 'X', 16, 'VALVE'),
    piece('FL2', 'V2', 'F2', 'X', 4, 'FLANGE'), piece('X2', 'F2', 'B', 'X', 116), piece('Y1', 'B', 'C', 'Y', 120),
  ],
  params,
};

test('a straight run split by flanges and a valve is one 240-inch leg', () => {
  const legs = groupStraightLegs(splitL.nodes, splitL.segments, (seg) => seg.length_in);
  for (const id of ['X1', 'FL1', 'VA1', 'FL2', 'X2']) assert.equal(legs.get(id).legLength_in, 240, id);
  assert.deepEqual(legs.get('FL1').segmentIds, ['X1', 'FL1', 'VA1', 'FL2', 'X2']);
  assert.equal(legs.get('Y1').legLength_in, 120);
});

test('an anchor or a direction change ends a leg', () => {
  const nodes = { A: { type: 'anchor' }, M: { type: 'anchor' }, B: {}, C: {} };
  const segments = [piece('P1', 'A', 'M', 'X', 50), piece('P2', 'M', 'B', 'X', 70), piece('P3', 'B', 'C', 'Y', 30)];
  const legs = groupStraightLegs(nodes, segments, (seg) => seg.length_in);
  assert.equal(legs.get('P1').legLength_in, 50);
  assert.equal(legs.get('P2').legLength_in, 70);
  assert.equal(legs.get('P3').legLength_in, 30);
});

test('splitting a leg does not change its guided-cantilever stress', () => {
  const plain = solveGC3D(plainL).results.legResults;
  const split = solveGC3D(splitL).results.legResults;
  const plainX = plain.find((leg) => leg.legId === 'X1');
  for (const leg of split.filter((row) => row.axis === 'X')) {
    assert.equal(leg.L_in, 240, leg.legId);
    assert.ok(Math.abs(leg.Sb_psi - plainX.Sb_psi) < 1e-6, `${leg.legId} ${leg.Sb_psi} vs ${plainX.Sb_psi}`);
    assert.ok(Math.abs(leg.F_lbf - plainX.F_lbf) < 1e-6, leg.legId);
  }
  assert.equal(split.find((leg) => leg.legId === 'FL1').elementLength_in, 4);
});

test('BM-01 in 3D Calc: flanges and valves bend over their straight leg, no runaway stress', () => {
  const { nodes, segments, fittingData } = canonicalToGC3D(loadBM01(), { params, includeSIF: true });
  const result = solveByTopologyRouterSync({ nodes, segments, params, fittingData, includeSIF: true });
  const legs = result.results.legResults;
  const byId = Object.fromEntries(legs.map((leg) => [leg.legId, leg]));
  // Header 100 → tee 180: pipe, flange, valve, flange, pipe, rest, reducer, pipe.
  for (const id of ['BM01-S01', 'BM01-S03', 'BM01-S04', 'BM01-S07', 'BM01-S08']) assert.ok(Math.abs(byId[id].L_in - 354.33) < 0.01, `${id} ${byId[id].L_in}`);
  // Branch tee 180 → 350: pipe, flange, valve, flange, pipe, pipe.
  for (const id of ['BM01-S13', 'BM01-S14', 'BM01-S15', 'BM01-S18']) assert.ok(Math.abs(byId[id].L_in - 177.17) < 0.01, `${id} ${byId[id].L_in}`);
  const maxStress = Math.max(...legs.map((leg) => leg.Sb_psi));
  assert.ok(maxStress < 200000, `max element stress ${maxStress} psi`);
});
